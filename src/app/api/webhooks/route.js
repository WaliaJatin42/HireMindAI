import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import {
  ensureDefaultPlans,
  recordWebhookEventOnce,
  syncCompletedStripeSession,
} from "@/lib/billing";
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
        await syncCompletedStripeSession(db, obj, { organizationId });
      } else if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") {
        const sub = await db.subscription.findUnique({ where: { organizationId } });
        if (sub && obj.id) {
          await db.invoice.upsert({
            where: { stripeInvoiceId: obj.id },
            update: {
              status: "paid",
              hostedUrl: obj.hosted_invoice_url || null,
            },
            create: {
              organizationId,
              subscriptionId: sub.id,
              stripeInvoiceId: obj.id,
              amountCents: obj.amount_paid ?? obj.amount_due ?? 0,
              currency: String(obj.currency || "usd").toUpperCase(),
              status: "paid",
              hostedUrl: obj.hosted_invoice_url || null,
              issuedAt: new Date(),
            },
          });
          if (obj.payment_intent) {
            const payId =
              typeof obj.payment_intent === "string"
                ? obj.payment_intent
                : obj.payment_intent.id;
            await db.payment.upsert({
              where: { stripePaymentId: payId },
              update: { status: "succeeded" },
              create: {
                organizationId,
                subscriptionId: sub.id,
                stripePaymentId: payId,
                amountCents: obj.amount_paid ?? 0,
                currency: String(obj.currency || "usd").toUpperCase(),
                status: "succeeded",
              },
            });
          }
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
