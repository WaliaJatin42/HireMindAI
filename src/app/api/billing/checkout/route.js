import crypto from "node:crypto";
import { z } from "zod";
import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { ensureDefaultPlans, ensureOrganizationSubscription } from "@/lib/billing";
import { db } from "@/lib/db";
import { getEnv } from "@/lib/env";
import { getStripe } from "@/lib/payments";
import { PERMISSIONS } from "@/lib/permissions";

const checkoutSchema = z.object({
  planCode: z.enum(["FREE", "STARTER", "GROWTH", "ENTERPRISE"]),
  interval: z.enum(["MONTHLY", "YEARLY"]).default("MONTHLY"),
});

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.BILLING_MANAGE,
      request.headers,
    );
    const body = checkoutSchema.parse(await request.json());

    const plans = await ensureDefaultPlans(db);
    const targetPlan = plans.find((p) => p.code === body.planCode);
    if (!targetPlan) {
      throw new AppError("NOT_FOUND", "Plan not found.", 404);
    }

    const currentSub = await ensureOrganizationSubscription(db, actor.organizationId);
    const amountCents =
      body.interval === "YEARLY" ? targetPlan.yearlyPriceCents : targetPlan.monthlyPriceCents;

    // If Stripe is configured and plan is paid, create a real Stripe Checkout Session.
    const env = getEnv();
    if (env.STRIPE_SECRET_KEY && amountCents > 0) {
      const stripe = getStripe();
      const origin = env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
      const session = await stripe.checkout.sessions.create({
        mode: "subscription",
        success_url: `${origin}/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/settings/billing?checkout=cancelled`,
        customer_email: actor.user?.email || undefined,
        metadata: {
          organizationId: actor.organizationId,
          planCode: targetPlan.code,
          interval: body.interval,
        },
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: amountCents,
              recurring: { interval: body.interval === "YEARLY" ? "year" : "month" },
              product_data: {
                name: `HireMind AI ${targetPlan.name}`,
              },
            },
          },
        ],
      });

      return apiSuccess({ mode: "stripe", checkoutUrl: session.url, sessionId: session.id }, 200, requestId);
    }

    // Safe local/test mode transition (also handles FREE downgrade without deleting any data).
    const now = new Date();
    const periodEnd = new Date(now);
    if (body.interval === "YEARLY") {
      periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    } else {
      periodEnd.setMonth(periodEnd.getMonth() + 1);
    }

    const result = await db.$transaction(async (tx) => {
      const subscription = await tx.subscription.update({
        where: { id: currentSub.id },
        data: {
          planId: targetPlan.id,
          interval: body.interval,
          status: "ACTIVE",
          currentPeriodStart: now,
          currentPeriodEnd: amountCents > 0 ? periodEnd : null,
          cancelAtPeriodEnd: false,
        },
        include: { plan: true },
      });

      let invoice = null;
      let payment = null;
      if (amountCents > 0) {
        const suffix = crypto.randomBytes(6).toString("hex");
        invoice = await tx.invoice.create({
          data: {
            organizationId: actor.organizationId,
            subscriptionId: subscription.id,
            stripeInvoiceId: `test_inv_${suffix}`,
            amountCents,
            currency: "USD",
            status: "paid",
            issuedAt: now,
          },
        });
        payment = await tx.payment.create({
          data: {
            organizationId: actor.organizationId,
            subscriptionId: subscription.id,
            stripePaymentId: `test_pay_${suffix}`,
            amountCents,
            currency: "USD",
            status: "succeeded",
          },
        });
      }

      return { subscription, invoice, payment };
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "billing.plan_changed",
      targetType: "subscription",
      targetId: result.subscription.id,
      metadata: {
        planCode: targetPlan.code,
        interval: body.interval,
        mode: "test",
        amountCents,
      },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ mode: "test", ...result }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
