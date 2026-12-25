import { AppError } from "./api-response.js";

export const JOB_STATUSES = Object.freeze({
  DRAFT: "DRAFT",
  PUBLISHED: "PUBLISHED",
  CLOSED: "CLOSED",
});

export function slugifyText(value) {
  return String(value ?? "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

/**
 * Generates a unique job slug inside an organization (appending -2, -3, ... if taken).
 */
export async function generateUniqueJobSlug(prismaClient, organizationId, title, excludeJobId) {
  const base = slugifyText(title) || "job";
  let candidate = base;
  let suffix = 1;

  while (suffix < 100) {
    const existing = await prismaClient.job.findFirst({
      where: {
        organizationId,
        slug: candidate,
        ...(excludeJobId ? { id: { not: excludeJobId } } : {}),
      },
      select: { id: true },
    });
    if (!existing) {
      return candidate;
    }
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }

  return `${base}-${Date.now()}`;
}

/**
 * Enforces the Module C rule: AI-generated job text MUST be reviewed and confirmed
 * by a human before it can ever be published.
 */
export function assertAiReviewBeforePublish({
  targetStatus,
  aiGenerated,
  aiReviewedAt,
  confirmAiReview,
}) {
  if (targetStatus === JOB_STATUSES.PUBLISHED && aiGenerated && !aiReviewedAt && !confirmAiReview) {
    throw new AppError(
      "AI_REVIEW_REQUIRED",
      "AI-generated drafts must be reviewed and confirmed before publishing.",
      422,
    );
  }
}

/**
 * Builds an immutable snapshot stored in `job_versions` on every create/update/state change.
 */
export function buildJobVersionSnapshot(job) {
  return {
    title: job.title,
    slug: job.slug,
    departmentId: job.departmentId ?? null,
    departmentName: job.department?.name ?? null,
    employmentType: job.employmentType,
    experienceMinYears: job.experienceMinYears ?? null,
    experienceMaxYears: job.experienceMaxYears ?? null,
    salaryMin: job.salaryMin ?? null,
    salaryMax: job.salaryMax ?? null,
    salaryCurrency: job.salaryCurrency,
    description: job.description,
    responsibilities: job.responsibilities ?? [],
    education: job.education ?? null,
    interviewTopics: job.interviewTopics ?? [],
    openings: job.openings,
    deadline: job.deadline ? new Date(job.deadline).toISOString() : null,
    status: job.status,
    aiGenerated: Boolean(job.aiGenerated),
    aiReviewedAt: job.aiReviewedAt ? new Date(job.aiReviewedAt).toISOString() : null,
    locations: (job.locations ?? []).map((loc) => ({
      label: loc.label,
      city: loc.city ?? null,
      country: loc.country ?? null,
      workMode: loc.workMode,
    })),
    requiredSkills: (job.requirements ?? [])
      .filter((req) => req.type === "REQUIRED")
      .map((req) => req.skill?.name ?? req.skillId),
    preferredSkills: (job.requirements ?? [])
      .filter((req) => req.type === "PREFERRED")
      .map((req) => req.skill?.name ?? req.skillId),
  };
}
