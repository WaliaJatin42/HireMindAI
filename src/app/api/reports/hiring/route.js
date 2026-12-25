import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { buildHiringReportData, buildReportCsv } from "@/lib/reports";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const organizationId = actor.organizationId;
    const url = new URL(request.url);
    const format = url.searchParams.get("format");

    const [jobs, applications, stageHistory, interviews] = await Promise.all([
      db.job.findMany({
        where: { organizationId },
        select: {
          id: true,
          title: true,
          status: true,
          openings: true,
          publishedAt: true,
          createdAt: true,
          createdBy: { select: { id: true, name: true, email: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.application.findMany({
        where: { organizationId },
        select: {
          id: true,
          jobId: true,
          stage: true,
          appliedAt: true,
          source: { select: { name: true } },
        },
      }),
      db.applicationStageHistory.findMany({
        where: { organizationId },
        orderBy: { changedAt: "asc" },
        select: {
          applicationId: true,
          fromStage: true,
          toStage: true,
          changedAt: true,
          changedBy: { select: { id: true, name: true, email: true } },
        },
      }),
      db.interview.findMany({
        where: { organizationId },
        select: { id: true, status: true, scheduledStart: true },
      }),
    ]);

    const report = buildHiringReportData({ jobs, applications, stageHistory, interviews });

    if (format === "csv") {
      // Restrict CSV export to roles with export permission and record in audit log.
      const { tenantDb: exportTenantDb } = await requirePermission(
        PERMISSIONS.CANDIDATES_EXPORT,
        request.headers,
      );
      const { ipAddress, userAgent } = getRequestMetadata(request.headers);
      await exportTenantDb.auditLogs.record({
        action: "reports.exported_csv",
        targetType: "report",
        targetId: organizationId,
        metadata: { rows: report.applicationsByJob.length },
        ipAddress,
        userAgent,
      });

      const csv = buildReportCsv(report);
      return new Response(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="hiremind-hiring-report.csv"',
          "x-request-id": requestId,
        },
      });
    }

    return apiSuccess(report, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
