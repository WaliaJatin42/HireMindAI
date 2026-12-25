import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { ensureDefaultPlans, recordWebhookEventOnce } from "@/lib/billing";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { getStripe } from "@/lib/payments";

/**
 * Module J: Signature-verified, idempotent webhook handler.
 * Every event ID is processed at most once via `webhooks.eventId`.
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const rawBody = await request.text();
    const sig = request.headers.get("stripe-signature");
    const env = getEnv();

    let event;
    if (env.STRIPE_WEBHOOK_SECRET) {
      if (!sig) {
        throw new AppError("INVALID_SIGNATURE", "Missing Stripe signature header.", 400);
      }
      const stripe = getStripe();
      try {
        event = stripe.webhooks.constructEvent(rawBody, sig, env.STRIPE_WEBHOOK_SECRET);
      } catch (err) {
        logger.warn({ err }, "Invalid Stripe webhook signature");
        throw new AppError("INVALID_SIGNATURE", "Webhook signature verification failed.", 400);
      }
    } else if (env.APP_ENV === "production") {
      throw new AppError(
        "WEBHOOK_UNCONFIGURED",
        "STRIPE_WEBHOOK_SECRET is required in production.",
        500,
      );
    } else {
      // Development/test fallback when webhook secret is not configured.
      event = JSON.parse(rawBody || "{}");
    }

    if (!event?.id || !event?.type) {
      throw new AppError("VALIDATION_ERROR", "Webhook event must include id and type.", 400);
    }

    const obj = event.data?.object || {};
    const organizationId = obj.metadata?.organizationId || null;

    const dedupe = await recordWebhookEventOnce(db, {
      provider: "stripe",
      eventId: event.id,
      eventType: event.type,
      organizationId,
      payload: event,
    });

    if (dedupe.duplicate) {
      return apiSuccess({ received: true, duplicate: true, eventId: event.id }, 200, requestId);
    }

    // Apply subscription state transitions idempotently.
    if (organizationId) {
      const plans = await ensureDefaultPlans(db);

      if (event.type === "checkout.session.completed") {
        const planCode = obj.metadata?.planCode || "STARTER";
        const interval = obj.metadata?.interval === "YEARLY" ? "YEARLY" : "MONTHLY";
        const targetPlan = plans.find((p) => p.code === planCode);
        if (targetPlan) {
          await db.subscription.upsert({
            where: { organizationId },
            update: {
              planId: targetPlan.id,
              interval,
              status: "ACTIVE",
              stripeCustomerId: obj.customer || null,
              stripeSubscriptionId: obj.subscription || null,
            },
            create: {
              organizationId,
              planId: targetPlan.id,
              interval,
              status: "ACTIVE",
              stripeCustomerId: obj.customer || null,
              stripeSubscriptionId: obj.subscription || null,
            },
          });
        }
      } else if (event.type === "invoice.payment_failed") {
        await db.subscription.updateMany({
          where: { organizationId },
          data: { status: "PAST_DUE" },
        });
      } else if (event.type === "customer.subscription.deleted") {
        const freePlan = plans.find((p) => p.code === "FREE");
        if (freePlan) {
          await db.subscription.updateMany({
            where: { organizationId },
            data: { planId: freePlan.id, status: "CANCELLED", cancelAtPeriodEnd: false },
          });
        }
      }
    }

    return apiSuccess({ received: true, duplicate: false, eventId: event.id }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
