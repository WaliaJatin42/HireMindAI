import {
  apiCursorList,
  apiError,
  apiSuccess,
  AppError,
  cursorPaginationSchema,
  getRequestId,
} from "@/lib/api-response";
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
import { createJobSchema, JOB_STATUS_VALUES } from "@/features/jobs/schemas/job-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.JOBS_READ, request.headers);
    const url = new URL(request.url);
    const pagination = cursorPaginationSchema.parse({
      cursor: url.searchParams.get("cursor") || undefined,
      limit: url.searchParams.get("limit") || undefined,
    });

    const rawStatus = url.searchParams.get("status") || undefined;
    const status = rawStatus && JOB_STATUS_VALUES.includes(rawStatus) ? rawStatus : undefined;
    const departmentId = url.searchParams.get("departmentId") || undefined;
    const q = url.searchParams.get("q") || undefined;

    const items = await tenantDb.jobs.list({
      status,
      departmentId,
      q,
      cursor: pagination.cursor,
      limit: pagination.limit,
    });

    return apiCursorList(items, pagination.limit, (item) => item.id, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const body = createJobSchema.parse(await request.json());

    // Enforce the Module C invariant: AI drafts can never be published without review.
    assertAiReviewBeforePublish({
      targetStatus: body.status,
      aiGenerated: body.aiGenerated,
      aiReviewedAt: null,
      confirmAiReview: body.confirmAiReview,
    });

    // Enforce the Module J active-job plan cap without deleting any existing data.
    if (body.status === JOB_STATUSES.PUBLISHED) {
      await assertActiveJobLimit(db, actor.organizationId, { additional: 1 });
    }

    // Verify department belongs to the caller's verified organization (404 otherwise).
    let departmentId = null;
    if (body.departmentId) {
      const dept = await tenantDb.departments.findById(body.departmentId);
      if (!dept) {
        throw new AppError("NOT_FOUND", "Department not found.", 404);
      }
      departmentId = dept.id;
    }

    const now = new Date();
    const isReviewed = Boolean(body.aiGenerated && body.confirmAiReview);
    const deadlineDate = body.deadline ? new Date(body.deadline) : null;
    if (deadlineDate && Number.isNaN(deadlineDate.getTime())) {
      throw new AppError("VALIDATION_ERROR", "Invalid deadline date.", 400);
    }

    const requiredList = deduplicateSkills(body.requiredSkills);
    const requiredSlugs = new Set(requiredList.map((s) => s.slug));
    // Preferred skills exclude anything already listed as required.
    const preferredList = deduplicateSkills(body.preferredSkills).filter(
      (s) => !requiredSlugs.has(s.slug),
    );

    const job = await db.$transaction(async (tx) => {
      const slug = await generateUniqueJobSlug(tx, actor.organizationId, body.title);
      const skillMap = await upsertNormalizedSkills(tx, [
        ...requiredList.map((s) => s.name),
        ...preferredList.map((s) => s.name),
      ]);

      const created = await tx.job.create({
        data: {
          organizationId: actor.organizationId,
          departmentId,
          createdById: actor.userId,
          title: body.title,
          slug,
          employmentType: body.employmentType,
          experienceMinYears: body.experienceMinYears ?? null,
          experienceMaxYears: body.experienceMaxYears ?? null,
          salaryMin: body.salaryMin ?? null,
          salaryMax: body.salaryMax ?? null,
          salaryCurrency: body.salaryCurrency,
          description: body.description,
          responsibilities: body.responsibilities,
          education: body.education || null,
          interviewTopics: body.interviewTopics,
          openings: body.openings,
          deadline: deadlineDate,
          status: body.status,
          currentVersion: 1,
          aiGenerated: body.aiGenerated,
          aiReviewedAt: isReviewed ? now : null,
          aiReviewedById: isReviewed ? actor.userId : null,
          publishedAt: body.status === JOB_STATUSES.PUBLISHED ? now : null,
          closedAt: body.status === JOB_STATUSES.CLOSED ? now : null,
          locations: {
            create: body.locations.map((loc) => ({
              organizationId: actor.organizationId,
              label: loc.label,
              city: loc.city || null,
              country: loc.country || null,
              workMode: loc.workMode,
            })),
          },
          requirements: {
            create: [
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
            ],
          },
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
          jobId: created.id,
          version: 1,
          status: created.status,
          snapshot: buildJobVersionSnapshot(created),
          changeNote: body.changeNote || (body.aiGenerated ? "Created from AI draft" : "Initial draft"),
          createdById: actor.userId,
        },
      });

      return created;
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: body.status === JOB_STATUSES.PUBLISHED ? "job.published" : "job.created",
      targetType: "job",
      targetId: job.id,
      metadata: {
        title: job.title,
        status: job.status,
        aiGenerated: job.aiGenerated,
        aiReviewed: Boolean(job.aiReviewedAt),
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ job }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
