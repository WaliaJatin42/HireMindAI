import { NextResponse } from "next/server";
import { apiError, AppError, getRequestId } from "@/lib/api-response";
import { readLocalStoredObject, verifyPreviewToken } from "@/lib/storage";

/**
 * Serves private local resumes/documents via short-lived HMAC-signed preview tokens.
 * In staging/production with S3/R2 configured, short-lived presigned S3 URLs are returned instead.
 */
export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { token } = await context.params;
    const payload = verifyPreviewToken(token);
    if (!payload?.key) {
      throw new AppError("EXPIRED_LINK", "Preview link is invalid or expired.", 403);
    }

    let buffer;
    try {
      buffer = await readLocalStoredObject(payload.key);
    } catch {
      throw new AppError("NOT_FOUND", "File not found.", 404);
    }

    const safeFileName = String(payload.fileName || "document").replace(/["\r\n]/g, "");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": payload.mimeType || "application/octet-stream",
        "Content-Disposition": `inline; filename="${safeFileName}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "x-request-id": requestId,
      },
    });
  } catch (error) {
    return apiError(error, requestId);
  }
}
