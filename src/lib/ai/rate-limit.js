import { AppError } from "../api-response.js";

export const DEFAULT_USER_HOURLY_LIMIT = 20;
export const DEFAULT_ORG_DAILY_LIMIT = 200;

/**
 * Database-backed sliding-window rate limiter for AI endpoints.
 * Works across restarts and without requiring Redis locally.
 */
export async function enforceAiRateLimit({
  prismaClient,
  organizationId,
  userId,
  userHourlyLimit = Number(process.env.AI_RATE_LIMIT_USER_PER_HOUR) || DEFAULT_USER_HOURLY_LIMIT,
  orgDailyLimit = Number(process.env.AI_RATE_LIMIT_ORG_PER_DAY) || DEFAULT_ORG_DAILY_LIMIT,
}) {
  const now = Date.now();
  const oneHourAgo = new Date(now - 60 * 60 * 1000);
  const oneDayAgo = new Date(now - 24 * 60 * 60 * 1000);

  if (userId) {
    const userCount = await prismaClient.aiUsageLog.count({
      where: {
        organizationId,
        userId,
        createdAt: { gte: oneHourAgo },
        status: { in: ["success", "validation_failed", "error"] },
      },
    });
    if (userCount >= userHourlyLimit) {
      throw new AppError(
        "RATE_LIMITED",
        `Hourly AI limit reached (${userHourlyLimit} requests/hour). Please try again shortly.`,
        429,
      );
    }
  }

  const orgCount = await prismaClient.aiUsageLog.count({
    where: {
      organizationId,
      createdAt: { gte: oneDayAgo },
      status: { in: ["success", "validation_failed", "error"] },
    },
  });
  if (orgCount >= orgDailyLimit) {
    throw new AppError(
      "RATE_LIMITED",
      `Daily organization AI limit reached (${orgDailyLimit} requests/day).`,
      429,
    );
  }
}
