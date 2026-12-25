import { NextResponse } from "next/server";
import { apiError, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { PERMISSIONS } from "@/lib/permissions";

/**
 * Privacy/GDPR full JSON data export for a single candidate (recorded in audit_logs).
 */
export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { tenantDb } = await requirePermission(PERMISSIONS.CANDIDATES_EXPORT, request.headers);
    const candidate = await tenantDb.candidates.findById(id);
    if (!candidate) {
      throw new AppError("NOT_FOUND", "Candidate not found.", 404);
    }

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "candidate.exported_privacy_bundle",
      targetType: "candidate",
      targetId: candidate.id,
      metadata: {},
      ipAddress,
      userAgent,
    });

    const payload = {
      exportedAt: new Date().toISOString(),
      candidate,
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="candidate-${candidate.id}.json"`,
        "Cache-Control": "private, no-store",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return apiError(error, requestId);
  }
}
