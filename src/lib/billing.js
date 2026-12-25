import { AppError } from "./api-response.js";

/**
 * Module J: Default subscription plans matching the product roadmap.
 */
export const DEFAULT_PLANS = Object.freeze([
  {
    code: "FREE",
    name: "Free",
    monthlyPriceCents: 0,
    yearlyPriceCents: 0,
    maxActiveJobs: 2,
    maxCandidates: 100,
    maxAiCallsPerMonth: 50,
    features: ["2 active jobs", "100 candidates", "50 AI calls / month", "Basic dashboard"],
  },
  {
    code: "STARTER",
    name: "Starter",
    monthlyPriceCents: 4900,
    yearlyPriceCents: 47000,
    maxActiveJobs: 10,
    maxCandidates: 1000,
    maxAiCallsPerMonth: 500,
    features: [
      "10 active jobs",
      "1,000 candidates",
      "500 AI calls / month",
      "AI resume screening & interview guides",
    ],
  },
  {
    code: "GROWTH",
    name: "Growth",
    monthlyPriceCents: 14900,
    yearlyPriceCents: 143000,
    maxActiveJobs: 30,
    maxCandidates: 10000,
    maxAiCallsPerMonth: 3000,
    features: [
      "30 active jobs",
      "10,000 candidates",
      "3,000 AI calls / month",
      "Reports, analytics & AI assistant",
    ],
  },
  {
    code: "ENTERPRISE",
    name: "Enterprise",
    monthlyPriceCents: 49900,
    yearlyPriceCents: 479000,
    maxActiveJobs: null,
    maxCandidates: null,
    maxAiCallsPerMonth: null,
    features: [
      "Unlimited active jobs",
      "Unlimited candidates",
      "Custom AI quotas",
      "Dedicated support & SLA",
    ],
  },
]);

export function getCurrentPeriodKey(date = new Date()) {
  return new Date(date).toISOString().slice(0, 7);
}

/**
 * Ensures the 4 canonical plans exist in `plans`.
 */
export async function ensureDefaultPlans(prismaClient) {
  const results = [];
  for (const plan of DEFAULT_PLANS) {
    const saved = await prismaClient.plan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        monthlyPriceCents: plan.monthlyPriceCents,
        yearlyPriceCents: plan.yearlyPriceCents,
        maxActiveJobs: plan.maxActiveJobs,
        maxCandidates: plan.maxCandidates,
        maxAiCallsPerMonth: plan.maxAiCallsPerMonth,
        features: plan.features,
        isActive: true,
      },
      create: {
        code: plan.code,
        name: plan.name,
        monthlyPriceCents: plan.monthlyPriceCents,
        yearlyPriceCents: plan.yearlyPriceCents,
        maxActiveJobs: plan.maxActiveJobs,
        maxCandidates: plan.maxCandidates,
        maxAiCallsPerMonth: plan.maxAiCallsPerMonth,
        features: plan.features,
        isActive: true,
      },
    });
    results.push(saved);
  }
  return results;
}

/**
 * Ensures an organization has an active subscription (defaults to FREE plan).
 */
export async function ensureOrganizationSubscription(prismaClient, organizationId) {
  const existing = await prismaClient.subscription.findUnique({
    where: { organizationId },
    include: { plan: true },
  });
  if (existing) return existing;

  const plans = await ensureDefaultPlans(prismaClient);
  const freePlan = plans.find((p) => p.code === "FREE");

  return prismaClient.subscription.create({
    data: {
      organizationId,
      planId: freePlan.id,
      status: "ACTIVE",
      interval: "MONTHLY",
    },
    include: { plan: true },
  });
}

/**
 * Blocks creating or publishing a new active (PUBLISHED) job above the plan limit
 * WITHOUT deleting existing data (safe downgrade behavior).
 */
export async function assertActiveJobLimit(prismaClient, organizationId, { additional = 1 } = {}) {
  const subscription = await ensureOrganizationSubscription(prismaClient, organizationId);
  const limit = subscription.plan?.maxActiveJobs;
  if (limit === null || limit === undefined) {
    return { allowed: true, limit: null, used: null, planCode: subscription.plan?.code };
  }

  const activeJobs = await prismaClient.job.count({
    where: { organizationId, status: "PUBLISHED" },
  });

  if (activeJobs + additional > limit) {
    throw new AppError(
      "PLAN_LIMIT_EXCEEDED",
      `Your ${subscription.plan.name} plan allows up to ${limit} active published jobs. Upgrade your plan or close an existing job first (no data will be deleted).`,
      403,
    );
  }

  return {
    allowed: true,
    limit,
    used: activeJobs,
    planCode: subscription.plan.code,
  };
}

/**
 * Processes a webhook event exactly once using `WebhookEvent.eventId` uniqueness.
 */
export async function recordWebhookEventOnce(prismaClient, { provider, eventId, eventType, organizationId = null, payload = {} }) {
  const existing = await prismaClient.webhookEvent.findUnique({
    where: { eventId },
  });
  if (existing) {
    return { duplicate: true, event: existing };
  }

  const created = await prismaClient.webhookEvent.create({
    data: {
      provider,
      eventId,
      eventType,
      organizationId,
      payload,
    },
  });
  return { duplicate: false, event: created };
}

/**
 * Idempotently activates a subscription and records its Invoice + Payment rows
 * from a verified Stripe Checkout Session. Safe to call from both webhooks and
 * the `/api/billing/sync` return handler without creating duplicates.
 */
export async function syncCompletedStripeSession(prismaClient, session, { organizationId } = {}) {
  const targetOrgId = organizationId || session?.metadata?.organizationId;
  if (!targetOrgId) {
    throw new AppError("VALIDATION_ERROR", "Stripe session is missing organizationId metadata.", 400);
  }
  if (session.payment_status && session.payment_status !== "paid" && session.status !== "complete") {
    return { synced: false, reason: "payment_not_completed" };
  }

  const plans = await ensureDefaultPlans(prismaClient);
  const planCode = session.metadata?.planCode || "STARTER";
  const interval = session.metadata?.interval === "YEARLY" ? "YEARLY" : "MONTHLY";
  const targetPlan = plans.find((p) => p.code === planCode);
  if (!targetPlan) {
    throw new AppError("NOT_FOUND", `Unknown plan code: ${planCode}`, 404);
  }

  const now = new Date();
  const periodEnd = new Date(now);
  if (interval === "YEARLY") {
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);
  } else {
    periodEnd.setMonth(periodEnd.getMonth() + 1);
  }

  const stripeCustomerId =
    typeof session.customer === "string" ? session.customer : session.customer?.id || null;
  const stripeSubscriptionId =
    typeof session.subscription === "string"
      ? session.subscription
      : session.subscription?.id || null;
  const stripeInvoiceId =
    typeof session.invoice === "string"
      ? session.invoice
      : session.invoice?.id || `cs_inv_${session.id}`;
  const stripePaymentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id || `cs_pay_${session.id}`;

  const hostedUrl =
    typeof session.invoice === "object" ? session.invoice?.hosted_invoice_url || null : null;
  const amountCents =
    typeof session.amount_total === "number"
      ? session.amount_total
      : interval === "YEARLY"
        ? targetPlan.yearlyPriceCents
        : targetPlan.monthlyPriceCents;
  const currency = String(session.currency || "usd").toUpperCase();

  return prismaClient.$transaction(async (tx) => {
    const subscription = await tx.subscription.upsert({
      where: { organizationId: targetOrgId },
      update: {
        planId: targetPlan.id,
        interval,
        status: "ACTIVE",
        stripeCustomerId,
        stripeSubscriptionId,
        currentPeriodStart: now,
        currentPeriodEnd: amountCents > 0 ? periodEnd : null,
        cancelAtPeriodEnd: false,
      },
      create: {
        organizationId: targetOrgId,
        planId: targetPlan.id,
        interval,
        status: "ACTIVE",
        stripeCustomerId,
        stripeSubscriptionId,
        currentPeriodStart: now,
        currentPeriodEnd: amountCents > 0 ? periodEnd : null,
        cancelAtPeriodEnd: false,
      },
      include: { plan: true },
    });

    let invoice = null;
    let payment = null;

    if (amountCents > 0) {
      invoice = await tx.invoice.upsert({
        where: { stripeInvoiceId },
        update: {
          status: "paid",
          ...(hostedUrl ? { hostedUrl } : {}),
        },
        create: {
          organizationId: targetOrgId,
          subscriptionId: subscription.id,
          stripeInvoiceId,
          amountCents,
          currency,
          status: "paid",
          hostedUrl,
          issuedAt: now,
        },
      });

      payment = await tx.payment.upsert({
        where: { stripePaymentId },
        update: { status: "succeeded" },
        create: {
          organizationId: targetOrgId,
          subscriptionId: subscription.id,
          stripePaymentId,
          amountCents,
          currency,
          status: "succeeded",
        },
      });
    }

    return { synced: true, subscription, invoice, payment };
  });
}
