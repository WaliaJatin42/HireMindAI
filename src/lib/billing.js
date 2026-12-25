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
