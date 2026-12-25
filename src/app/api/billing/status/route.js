import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import {
  ensureDefaultPlans,
  ensureOrganizationSubscription,
  getCurrentPeriodKey,
} from "@/lib/billing";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const organizationId = actor.organizationId;

    const [plans, subscription, activeJobs, totalCandidates, aiCallsThisMonth, invoices, payments] =
      await Promise.all([
        ensureDefaultPlans(db),
        ensureOrganizationSubscription(db, organizationId),
        db.job.count({ where: { organizationId, status: "PUBLISHED" } }),
        db.candidate.count({ where: { organizationId } }),
        db.aiUsageLog.count({
          where: {
            organizationId,
            createdAt: {
              gte: new Date(`${getCurrentPeriodKey()}-01T00:00:00.000Z`),
            },
          },
        }),
        db.invoice.findMany({
          where: { organizationId },
          orderBy: { issuedAt: "desc" },
          take: 20,
        }),
        db.payment.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 20,
        }),
      ]);

    const order = ["FREE", "STARTER", "GROWTH", "ENTERPRISE"];
    const sortedPlans = [...plans].sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));

    return apiSuccess(
      {
        plans: sortedPlans,
        subscription,
        usage: {
          periodKey: getCurrentPeriodKey(),
          activeJobs,
          totalCandidates,
          aiCallsThisMonth,
        },
        invoices,
        payments,
        stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY),
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
