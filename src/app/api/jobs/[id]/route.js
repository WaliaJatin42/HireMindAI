import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { assertActiveJobLimit } from "@/lib/billing";
import { db } from "@/lib/db";
import {
  assertAiReviewBeforePublish,
  buildJobVersionSnapshot,
  generateUniqueJobSlug,
  JOB_STATUSES,
} from "@/lib/jobs";
import { PERMISSIONS } from "@/lib/permissions";
import { deduplicateSkills, upsertNormalizedSkills } from "@/lib/skills";
import { updateJobSchema } from "@/features/jobs/schemas/job-schemas";

export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { tenantDb } = await requirePermission(PERMISSIONS.JOBS_READ, request.headers);
    const job = await tenantDb.jobs.findById(id);
    if (!job) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }
    return apiSuccess({ job }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function PATCH(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const body = updateJobSchema.parse(await request.json());

    // Scoped lookup returns null for any ID belonging to another org (404).
    const existing = await tenantDb.jobs.findById(id);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }

    const nextStatus = body.status ?? existing.status;
    assertAiReviewBeforePublish({
      targetStatus: nextStatus,
      aiGenerated: existing.aiGenerated,
      aiReviewedAt: existing.aiReviewedAt,
      confirmAiReview: body.confirmAiReview,
    });

    if (nextStatus === JOB_STATUSES.PUBLISHED && existing.status !== JOB_STATUSES.PUBLISHED) {
      await assertActiveJobLimit(db, actor.organizationId, { additional: 1 });
    }

    let departmentId = existing.departmentId;
    if (body.departmentId !== undefined) {
      if (!body.departmentId) {
        departmentId = null;
      } else {
        const dept = await tenantDb.departments.findById(body.departmentId);
        if (!dept) {
          throw new AppError("NOT_FOUND", "Department not found.", 404);
        }
        departmentId = dept.id;
      }
    }

    const nextExpMin =
      body.experienceMinYears !== undefined ? body.experienceMinYears : existing.experienceMinYears;
    const nextExpMax =
      body.experienceMaxYears !== undefined ? body.experienceMaxYears : existing.experienceMaxYears;
    if (nextExpMin != null && nextExpMax != null && nextExpMax < nextExpMin) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Max experience must be greater than or equal to min experience.",
        400,
      );
    }

    const nextSalaryMin = body.salaryMin !== undefined ? body.salaryMin : existing.salaryMin;
    const nextSalaryMax = body.salaryMax !== undefined ? body.salaryMax : existing.salaryMax;
    if (nextSalaryMin != null && nextSalaryMax != null && nextSalaryMax < nextSalaryMin) {
      throw new AppError(
        "VALIDATION_ERROR",
        "Max salary must be greater than or equal to min salary.",
        400,
      );
    }

    let deadline = existing.deadline;
    if (body.deadline !== undefined) {
      deadline = body.deadline ? new Date(body.deadline) : null;
      if (deadline && Number.isNaN(deadline.getTime())) {
        throw new AppError("VALIDATION_ERROR", "Invalid deadline date.", 400);
      }
    }

    const now = new Date();
    const markAiReviewed = Boolean(existing.aiGenerated && !existing.aiReviewedAt && body.confirmAiReview);
    const nextVersion = existing.currentVersion + 1;

    const updatedJob = await db.$transaction(async (tx) => {
      const slug =
        body.title && body.title !== existing.title
          ? await generateUniqueJobSlug(tx, actor.organizationId, body.title, existing.id)
          : existing.slug;

      if (body.locations !== undefined) {
        await tx.jobLocation.deleteMany({
          where: { organizationId: actor.organizationId, jobId: existing.id },
        });
      }

      let requirementCreates = null;
      if (body.requiredSkills !== undefined || body.preferredSkills !== undefined) {
        const currentRequired = existing.requirements
          .filter((r) => r.type === "REQUIRED")
          .map((r) => r.skill.name);
        const currentPreferred = existing.requirements
          .filter((r) => r.type === "PREFERRED")
          .map((r) => r.skill.name);

        const requiredList = deduplicateSkills(body.requiredSkills ?? currentRequired);
        const requiredSlugs = new Set(requiredList.map((s) => s.slug));
        const preferredList = deduplicateSkills(body.preferredSkills ?? currentPreferred).filter(
          (s) => !requiredSlugs.has(s.slug),
        );

        const skillMap = await upsertNormalizedSkills(tx, [
          ...requiredList.map((s) => s.name),
          ...preferredList.map((s) => s.name),
        ]);

        await tx.jobRequirement.deleteMany({
          where: { organizationId: actor.organizationId, jobId: existing.id },
        });

        requirementCreates = [
          ...requiredList.map((s) => ({
            organizationId: actor.organizationId,
            skillId: skillMap.get(s.slug).id,
            type: "REQUIRED",
          })),
          ...preferredList.map((s) => ({
            organizationId: actor.organizationId,
            skillId: skillMap.get(s.slug).id,
            type: "PREFERRED",
          })),
        ];
      }

      const updated = await tx.job.update({
        where: { id: existing.id },
        data: {
          title: body.title ?? existing.title,
          slug,
          departmentId,
          employmentType: body.employmentType ?? existing.employmentType,
          experienceMinYears: nextExpMin,
          experienceMaxYears: nextExpMax,
          salaryMin: nextSalaryMin,
          salaryMax: nextSalaryMax,
          salaryCurrency: body.salaryCurrency ?? existing.salaryCurrency,
          description: body.description ?? existing.description,
          responsibilities: body.responsibilities ?? existing.responsibilities,
          education: body.education !== undefined ? body.education || null : existing.education,
          interviewTopics: body.interviewTopics ?? existing.interviewTopics,
          openings: body.openings ?? existing.openings,
          deadline,
          status: nextStatus,
          currentVersion: nextVersion,
          ...(markAiReviewed ? { aiReviewedAt: now, aiReviewedById: actor.userId } : {}),
          ...(nextStatus === JOB_STATUSES.PUBLISHED && existing.status !== JOB_STATUSES.PUBLISHED
            ? { publishedAt: now, closedAt: null }
            : {}),
          ...(nextStatus === JOB_STATUSES.CLOSED && existing.status !== JOB_STATUSES.CLOSED
            ? { closedAt: now }
            : {}),
          ...(body.locations !== undefined
            ? {
                locations: {
                  create: body.locations.map((loc) => ({
                    organizationId: actor.organizationId,
                    label: loc.label,
                    city: loc.city || null,
                    country: loc.country || null,
                    workMode: loc.workMode,
                  })),
                },
              }
            : {}),
          ...(requirementCreates ? { requirements: { create: requirementCreates } } : {}),
        },
        include: {
          department: { select: { id: true, name: true, slug: true } },
          locations: true,
          requirements: {
            include: { skill: { select: { id: true, name: true, slug: true } } },
          },
        },
      });

      await tx.jobVersion.create({
        data: {
          organizationId: actor.organizationId,
          jobId: updated.id,
          version: nextVersion,
          status: updated.status,
          snapshot: buildJobVersionSnapshot(updated),
          changeNote:
            body.changeNote ||
            (nextStatus !== existing.status
              ? `Status changed from ${existing.status} to ${nextStatus}`
              : "Updated job details"),
          createdById: actor.userId,
        },
      });

      return tx.job.findFirst({
        where: { id: updated.id, organizationId: actor.organizationId },
        include: {
          department: { select: { id: true, name: true, slug: true } },
          locations: true,
          requirements: {
            include: { skill: { select: { id: true, name: true, slug: true } } },
          },
          versions: {
            orderBy: { version: "desc" },
            include: {
              createdBy: { select: { id: true, name: true, email: true } },
            },
          },
        },
      });
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    const action =
      nextStatus !== existing.status
        ? nextStatus === JOB_STATUSES.PUBLISHED
          ? "job.published"
          : nextStatus === JOB_STATUSES.CLOSED
            ? "job.closed"
            : "job.status_changed"
        : "job.updated";

    await tenantDb.auditLogs.record({
      action,
      targetType: "job",
      targetId: updatedJob.id,
      metadata: {
        version: updatedJob.currentVersion,
        previousStatus: existing.status,
        nextStatus: updatedJob.status,
        aiReviewed: markAiReviewed || Boolean(updatedJob.aiReviewedAt),
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ job: updatedJob }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { tenantDb } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const deleted = await tenantDb.jobs.remove(id);

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "job.deleted",
      targetType: "job",
      targetId: deleted.id,
      metadata: {},
      ipAddress,
      userAgent,
    });

    return apiSuccess(deleted, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
