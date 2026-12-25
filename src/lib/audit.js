import { logger } from "./logger.js";

/**
 * Extracts client IP and user agent for audit trail entries.
 */
export function getRequestMetadata(headers) {
  const forwarded = headers?.get("x-forwarded-for");
  const ipAddress = forwarded ? forwarded.split(",")[0]?.trim() || null : headers?.get("x-real-ip") ?? null;
  const userAgent = headers?.get("user-agent") ?? null;
  return { ipAddress, userAgent };
}

/**
 * Writes a non-throwing audit log entry (useful in auth hooks where logging must
 * not break user sign-in). Use `tenantDb.auditLogs.record(...)` inside tenant routes.
 */
export async function recordAuditLog(prismaClient, entry) {
  try {
    await prismaClient.auditLog.create({
      data: {
        organizationId: entry.organizationId ?? null,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        targetType: entry.targetType,
        targetId: entry.targetId ?? null,
        metadata: entry.metadata ?? {},
        ipAddress: entry.ipAddress ?? null,
        userAgent: entry.userAgent ?? null,
      },
    });
  } catch (err) {
    logger.warn({ err, action: entry.action }, "Failed to write audit log entry");
  }
}
