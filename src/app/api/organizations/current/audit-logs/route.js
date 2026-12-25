import {
  apiCursorList,
  apiError,
  cursorPaginationSchema,
  getRequestId,
} from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.AUDIT_READ, request.headers);
    const url = new URL(request.url);
    const query = cursorPaginationSchema.parse({
      cursor: url.searchParams.get("cursor") || undefined,
      limit: url.searchParams.get("limit") || undefined,
    });

    const items = await tenantDb.auditLogs.list(query);
    return apiCursorList(items, query.limit, (item) => item.id, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
