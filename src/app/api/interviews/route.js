import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { sendInterviewEmail } from "@/lib/email";
import {
  buildCalendarEventId,
  buildInterviewNotificationDedupeKey,
  formatInTimezone,
  parseScheduleWindow,
  resolveMeetingUrl,
} from "@/lib/interviews";
import { logger } from "@/lib/logger";
import { ORG_ROLES, PERMISSIONS } from "@/lib/permissions";
import { scheduleInterviewSchema } from "@/features/interviews/schemas/interview-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.INTERVIEWS_READ_ASSIGNED, request.headers);
    const organizationId = actor.organizationId;

    // Interviewers see only their own assigned interviews; hiring/recruiting roles see org interviews.
    const whereClause =
      actor.orgRole === ORG_ROLES.INTERVIEWER
        ? { organizationId, interviewer: { userId: actor.userId } }
        : { organizationId };

    const [interviews, applications, members, jobs] = await Promise.all([
      db.interview.findMany({
        where: whereClause,
        orderBy: { scheduledStart: "asc" },
        include: {
          candidate: { select: { id: true, fullName: true, email: true } },
          job: { select: { id: true, title: true } },
          interviewer: {
            include: { user: { select: { id: true, name: true, email: true } } },
          },
          feedbacks: {
            orderBy: { submittedAt: "desc" },
            include: {
              author: { select: { id: true, name: true, email: true } },
              ratings: true,
            },
          },
        },
      }),
      db.application.findMany({
        where: { organizationId },
        orderBy: { appliedAt: "desc" },
        take: 50,
        select: {
          id: true,
          stage: true,
          candidate: { select: { id: true, fullName: true, email: true } },
          job: { select: { id: true, title: true } },
        },
      }),
      db.membership.findMany({
        where: { organizationId },
        select: {
          role: true,
          user: { select: { id: true, name: true, email: true } },
        },
      }),
      db.job.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        select: { id: true, title: true, status: true },
      }),
    ]);

    return apiSuccess(
      {
        interviews,
        applications,
        members: members.map((m) => ({ ...m.user, role: m.role })),
        jobs,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = scheduleInterviewSchema.parse(await request.json());

    const application = await db.application.findFirst({
      where: { id: body.applicationId, organizationId: actor.organizationId },
      include: {
        candidate: { select: { id: true, fullName: true, email: true } },
        job: { select: { id: true, title: true } },
      },
    });
    if (!application) {
      throw new AppError("NOT_FOUND", "Application not found.", 404);
    }

    let windowData;
    try {
      windowData = parseScheduleWindow(body.scheduledStart, body.scheduledEnd, body.timezone);
    } catch (err) {
      throw new AppError("VALIDATION_ERROR", err.message, 400);
    }

    const calendarEventId = buildCalendarEventId({
      organizationId: actor.organizationId,
      applicationId: application.id,
      idempotencyKey: body.idempotencyKey,
    });

    // Idempotency guard: if the caller retries with the same idempotencyKey, return the existing interview.
    if (body.idempotencyKey) {
      const existing = await db.interview.findFirst({
        where: { organizationId: actor.organizationId, calendarEventId },
        include: {
          candidate: { select: { id: true, fullName: true, email: true } },
          job: { select: { id: true, title: true } },
          interviewer: { include: { user: { select: { id: true, name: true, email: true } } } },
        },
      });
      if (existing) {
        return apiSuccess({ interview: existing, duplicate: true }, 200, requestId);
      }
    }

    let interviewerId = null;
    let interviewerEmail = null;
    let interviewerName = null;
    if (body.interviewerUserId) {
      const membership = await db.membership.findUnique({
        where: {
          organizationId_userId: {
            organizationId: actor.organizationId,
            userId: body.interviewerUserId,
          },
        },
        include: { user: { select: { id: true, name: true, email: true } } },
      });
      if (!membership) {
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
          calendarEmail: membership.user.email,
        },
      });
      interviewerId = interviewer.id;
      interviewerEmail = membership.user.email;
      interviewerName = membership.user.name;
    }

    const meetingUrl = resolveMeetingUrl({
      meetingProvider: body.meetingProvider,
      providedUrl: body.meetingUrl,
      calendarEventId,
    });

    const interview = await db.interview.create({
      data: {
        organizationId: actor.organizationId,
        applicationId: application.id,
        jobId: application.jobId,
        candidateId: application.candidateId,
        interviewerId,
        title: body.title,
        scheduledStart: windowData.scheduledStart,
        scheduledEnd: windowData.scheduledEnd,
        timezone: windowData.timezone,
        status: "SCHEDULED",
        meetingProvider: body.meetingProvider,
        meetingUrl,
        calendarEventId,
        notes: body.notes || null,
      },
      include: {
        candidate: { select: { id: true, fullName: true, email: true } },
        job: { select: { id: true, title: true } },
        interviewer: { include: { user: { select: { id: true, name: true, email: true } } } },
      },
    });

    // Record idempotent notification rows & dispatch emails cleanly (no duplicates on retry).
    const recipients = [{ email: application.candidate.email, name: application.candidate.fullName }];
    if (interviewerEmail && interviewerEmail.toLowerCase() !== application.candidate.email.toLowerCase()) {
      recipients.push({ email: interviewerEmail, name: interviewerName });
    }

    const scheduledLabel = formatInTimezone(interview.scheduledStart, interview.timezone);
    for (const recipient of recipients) {
      const dedupeKey = buildInterviewNotificationDedupeKey({
        interviewId: interview.id,
        eventType: "scheduled",
        recipientEmail: recipient.email,
        scheduledStartIso: interview.scheduledStart,
      });

      const existingNotif = await db.notification.findUnique({ where: { dedupeKey } });
      if (existingNotif) continue;

      const notif = await db.notification.create({
        data: {
          organizationId: actor.organizationId,
          dedupeKey,
          channel: "email",
          recipientEmail: recipient.email,
          subject: `Interview scheduled: ${application.job.title}`,
          status: "PENDING",
        },
      });

      try {
        await sendInterviewEmail({
          to: recipient.email,
          recipientName: recipient.name,
          eventType: "scheduled",
          jobTitle: application.job.title,
          orgName: actor.organization?.name || "HireMind AI",
          scheduledLabel,
          timezone: interview.timezone,
          meetingUrl: interview.meetingUrl,
        });
        await db.notification.update({
          where: { id: notif.id },
          data: { status: "SENT", sentAt: new Date() },
        });
      } catch (err) {
        logger.warn({ err, interviewId: interview.id }, "Interview invite email delivery failed");
        await db.notification.update({
          where: { id: notif.id },
          data: { status: "FAILED", errorMessage: String(err?.message || err).slice(0, 300) },
        });
      }
    }

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "interview.scheduled",
      targetType: "interview",
      targetId: interview.id,
      metadata: {
        jobId: interview.jobId,
        candidateId: interview.candidateId,
        timezone: interview.timezone,
        meetingProvider: interview.meetingProvider,
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ interview, duplicate: false }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
