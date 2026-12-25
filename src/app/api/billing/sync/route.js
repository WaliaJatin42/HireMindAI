import { z } from "zod";
import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { syncCompletedStripeSession } from "@/lib/billing";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getStripe } from "@/lib/payments";
import { PERMISSIONS } from "@/lib/permissions";

const syncSchema = z.object({
  sessionId: z.string().trim().min(1).optional(),
});

/**
 * Syncs completed Stripe Checkout Sessions directly with Stripe's API so
 * local development (where Stripe webhooks can't reach localhost) and delayed
 * webhook deliveries both upgrade the plan and record Invoice + Payment rows.
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.ORG_READ,
      request.headers,
    );
    const raw = await request.json().catch(() => ({}));
    const body = syncSchema.parse(raw);

    const env = getEnv();
    if (!env.STRIPE_SECRET_KEY) {
      return apiSuccess({ synced: false, reason: "stripe_not_configured" }, 200, requestId);
    }

    const stripe = getStripe();
    let session = null;

    if (body.sessionId) {
      const retrieved = await stripe.checkout.sessions.retrieve(body.sessionId, {
        expand: ["invoice"],
      });
      // Strict tenant isolation: never allow one org to claim another org's checkout session.
      if (retrieved.metadata?.organizationId !== actor.organizationId) {
        throw new AppError("FORBIDDEN", "Checkout session does not belong to this workspace.", 403);
      }
      session = retrieved;
    } else {
      // Fallback: find the most recent paid checkout session belonging to this organization.
      const list = await stripe.checkout.sessions.list({
        limit: 20,
        expand: ["data.invoice"],
      });
      session =
        list.data.find(
          (s) =>
            s.metadata?.organizationId === actor.organizationId &&
            (s.payment_status === "paid" || s.status === "complete"),
        ) || null;
    }

    if (!session) {
      return apiSuccess({ synced: false, reason: "no_completed_session_found" }, 200, requestId);
    }

    const result = await syncCompletedStripeSession(db, session, {
      organizationId: actor.organizationId,
    });

    if (result.synced) {
      const { ipAddress, userAgent } = getRequestMetadata(request.headers);
      await tenantDb.auditLogs.record({
        action: "billing.synced_stripe",
        targetType: "subscription",
        targetId: result.subscription.id,
        metadata: {
          planCode: result.subscription.plan?.code,
          stripeSessionId: session.id,
          amountCents: session.amount_total,
        },
        ipAddress,
        userAgent,
      });
    }

    return apiSuccess(result, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
