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
import { APPLICATION_STAGES, createTrackingToken } from "@/lib/candidates";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { createApplicationSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_READ_ALL,
      request.headers,
    );
    const url = new URL(request.url);
    const pagination = cursorPaginationSchema.parse({
      cursor: url.searchParams.get("cursor") || undefined,
      limit: url.searchParams.get("limit") || 100,
    });
    const rawStage = url.searchParams.get("stage") || undefined;
    const stage = rawStage && APPLICATION_STAGES.includes(rawStage) ? rawStage : undefined;
    const jobId = url.searchParams.get("jobId") || undefined;

    const items = await tenantDb.applications.list({
      jobId,
      stage,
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
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = createApplicationSchema.parse(await request.json());

    const [candidate, job] = await Promise.all([
      tenantDb.candidates.findById(body.candidateId),
      tenantDb.jobs.findById(body.jobId),
    ]);
    if (!candidate) {
      throw new AppError("NOT_FOUND", "Candidate not found.", 404);
    }
    if (!job) {
      throw new AppError("NOT_FOUND", "Job not found.", 404);
    }

    const existing = await db.application.findUnique({
      where: { candidateId_jobId: { candidateId: candidate.id, jobId: job.id } },
      select: { id: true },
    });
    if (existing) {
      throw new AppError("ALREADY_APPLIED", "This candidate already has an application for this job.", 409);
    }

    const { tokenHash } = createTrackingToken();
    const application = await db.$transaction(async (tx) => {
      const created = await tx.application.create({
        data: {
          organizationId: actor.organizationId,
          candidateId: candidate.id,
          jobId: job.id,
          stage: "APPLIED",
          coverNote: body.coverNote || null,
          trackingTokenHash: tokenHash,
        },
      });
      await tx.applicationStageHistory.create({
        data: {
          organizationId: actor.organizationId,
          applicationId: created.id,
          fromStage: null,
          toStage: "APPLIED",
          reason: "Added to pipeline",
          changedById: actor.userId,
        },
      });
      return created;
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "application.created",
      targetType: "candidate",
      targetId: candidate.id,
      metadata: { applicationId: application.id, jobId: job.id, stage: "APPLIED" },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ application }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
