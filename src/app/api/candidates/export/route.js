import { NextResponse } from "next/server";
import { apiError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { buildCandidatesCsv } from "@/lib/candidates";
import { PERMISSIONS } from "@/lib/permissions";

/**
 * Role-restricted CSV export (Owner / HR Admin only) recorded in audit_logs.
 */
export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.CANDIDATES_EXPORT, request.headers);
    const candidates = await tenantDb.candidates.list({ limit: 100 });
    const csv = buildCandidatesCsv(candidates);

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "candidates.exported_csv",
      targetType: "organization",
      targetId: tenantDb.organizationId,
      metadata: { rowCount: candidates.length },
      ipAddress,
      userAgent,
    });

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="hiremind-candidates.csv"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return apiError(error, requestId);
  }
}
