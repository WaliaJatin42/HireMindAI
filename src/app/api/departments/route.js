import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { slugifyText } from "@/lib/jobs";
import { PERMISSIONS } from "@/lib/permissions";
import { createDepartmentSchema } from "@/features/jobs/schemas/job-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.JOBS_READ, request.headers);
    const departments = await tenantDb.departments.list();
    return apiSuccess({ departments }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(PERMISSIONS.JOBS_MANAGE, request.headers);
    const body = createDepartmentSchema.parse(await request.json());
    const slug = slugifyText(body.name);
    if (!slug) {
      throw new AppError("VALIDATION_ERROR", "Invalid department name.", 400);
    }

    const existing = await db.department.findUnique({
      where: {
        organizationId_slug: {
          organizationId: actor.organizationId,
          slug,
        },
      },
      select: { id: true },
    });
    if (existing) {
      throw new AppError("DUPLICATE_DEPARTMENT", "That department already exists.", 409);
    }

    const department = await tenantDb.departments.create({
      name: body.name,
      slug,
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "department.created",
      targetType: "department",
      targetId: department.id,
      metadata: { name: department.name, slug: department.slug },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ department }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
