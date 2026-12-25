import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { sendInterviewEmail } from "@/lib/email";
import {
  buildInterviewNotificationDedupeKey,
  formatInTimezone,
  parseScheduleWindow,
} from "@/lib/interviews";
import { logger } from "@/lib/logger";
import { PERMISSIONS } from "@/lib/permissions";
import { updateInterviewSchema } from "@/features/interviews/schemas/interview-schemas";

export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor } = await requirePermission(PERMISSIONS.INTERVIEWS_READ_ASSIGNED, request.headers);

    const interview = await db.interview.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        candidate: { select: { id: true, fullName: true, email: true } },
        job: { select: { id: true, title: true } },
        interviewer: { include: { user: { select: { id: true, name: true, email: true } } } },
        feedbacks: {
          orderBy: { submittedAt: "desc" },
          include: {
            author: { select: { id: true, name: true, email: true } },
            ratings: true,
          },
        },
      },
    });
    if (!interview) {
      throw new AppError("NOT_FOUND", "Interview not found.", 404);
    }
    return apiSuccess({ interview }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function PATCH(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = updateInterviewSchema.parse(await request.json());

    const existing = await db.interview.findFirst({
      where: { id, organizationId: actor.organizationId },
      include: {
        candidate: { select: { fullName: true, email: true } },
        job: { select: { title: true } },
        interviewer: { include: { user: { select: { name: true, email: true } } } },
      },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Interview not found.", 404);
    }

    const startInput = body.scheduledStart ?? existing.scheduledStart.toISOString();
    const endInput = body.scheduledEnd ?? existing.scheduledEnd.toISOString();
    const timezoneInput = body.timezone ?? existing.timezone;

    let windowData;
    try {
      windowData = parseScheduleWindow(startInput, endInput, timezoneInput);
    } catch (err) {
      throw new AppError("VALIDATION_ERROR", err.message, 400);
    }

    const timeChanged =
      windowData.scheduledStart.getTime() !== existing.scheduledStart.getTime() ||
      windowData.scheduledEnd.getTime() !== existing.scheduledEnd.getTime();

    let nextStatus = body.status ?? existing.status;
    if (timeChanged && !body.status && existing.status !== "CANCELLED") {
      nextStatus = "RESCHEDULED";
    }

    let nextInterviewerId = existing.interviewerId;
    if (body.interviewerUserId !== undefined) {
      if (!body.interviewerUserId) {
        nextInterviewerId = null;
      } else {
        const member = await db.membership.findUnique({
          where: {
            organizationId_userId: {
              organizationId: actor.organizationId,
              userId: body.interviewerUserId,
            },
          },
          include: { user: { select: { email: true } } },
        });
        if (!member) {
          throw new AppError("NOT_FOUND", "Interviewer not found in this organization.", 404);
        }
        const interviewer = await db.interviewer.upsert({
          where: {
            organizationId_userId: {
              organizationId: actor.organizationId,
              userId: body.interviewerUserId,
            },
          },
          update: { timezone: windowData.timezone },
          create: {
            organizationId: actor.organizationId,
            userId: body.interviewerUserId,
            timezone: windowData.timezone,
            calendarEmail: member.user.email,
          },
        });
        nextInterviewerId = interviewer.id;
      }
    }

    const updated = await db.interview.update({
      where: { id: existing.id },
      data: {
        title: body.title ?? existing.title,
        scheduledStart: windowData.scheduledStart,
        scheduledEnd: windowData.scheduledEnd,
        timezone: windowData.timezone,
        status: nextStatus,
        interviewerId: nextInterviewerId,
        meetingUrl: body.meetingUrl !== undefined ? body.meetingUrl || null : existing.meetingUrl,
        notes: body.notes !== undefined ? body.notes || null : existing.notes,
      },
      include: {
        candidate: { select: { id: true, fullName: true, email: true } },
        job: { select: { id: true, title: true } },
        interviewer: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });

    // Send deduplicated reschedule/cancellation notice only when slot or cancellation changed.
    const eventType =
      nextStatus === "CANCELLED" && existing.status !== "CANCELLED"
        ? "cancelled"
        : timeChanged
          ? "rescheduled"
          : null;

    if (eventType) {
      const dedupeKey = buildInterviewNotificationDedupeKey({
        interviewId: updated.id,
        eventType,
        recipientEmail: updated.candidate.email,
        scheduledStartIso: updated.scheduledStart,
      });
      const alreadySent = await db.notification.findUnique({ where: { dedupeKey } });
      if (!alreadySent) {
        const notif = await db.notification.create({
          data: {
            organizationId: actor.organizationId,
            dedupeKey,
            channel: "email",
            recipientEmail: updated.candidate.email,
            subject: `Interview ${eventType}: ${updated.job.title}`,
            status: "PENDING",
          },
        });
        try {
          await sendInterviewEmail({
            to: updated.candidate.email,
            recipientName: updated.candidate.fullName,
            eventType,
            jobTitle: updated.job.title,
            orgName: actor.organization?.name || "HireMind AI",
            scheduledLabel: formatInTimezone(updated.scheduledStart, updated.timezone),
            timezone: updated.timezone,
            meetingUrl: updated.meetingUrl,
          });
          await db.notification.update({
            where: { id: notif.id },
            data: { status: "SENT", sentAt: new Date() },
          });
        } catch (err) {
          logger.warn({ err, interviewId: updated.id }, "Interview update notification failed");
          await db.notification.update({
            where: { id: notif.id },
            data: { status: "FAILED", errorMessage: String(err?.message || err).slice(0, 300) },
          });
        }
      }
    }

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action:
        eventType === "cancelled"
          ? "interview.cancelled"
          : eventType === "rescheduled"
            ? "interview.rescheduled"
            : "interview.updated",
      targetType: "interview",
      targetId: updated.id,
      metadata: { status: updated.status, timezone: updated.timezone },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ interview: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );

    const existing = await db.interview.findFirst({
      where: { id, organizationId: actor.organizationId },
    });
    if (!existing) {
      throw new AppError("NOT_FOUND", "Interview not found.", 404);
    }

    const updated = await db.interview.update({
      where: { id: existing.id },
      data: { status: "CANCELLED" },
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "interview.cancelled",
      targetType: "interview",
      targetId: updated.id,
      metadata: {},
      ipAddress,
      userAgent,
    });

    return apiSuccess({ interview: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
