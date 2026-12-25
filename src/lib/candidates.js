import crypto from "node:crypto";
import { AppError } from "./api-response.js";
import { deleteStoredObjectSafe } from "./storage.js";

export const DEFAULT_RETENTION_DAYS = 730; // 24 months
export const CONSENT_NOTICE_VERSION = "2026-12-v1";
export const CONSENT_NOTICE_TEXT =
  "I consent to this organization processing my application data, resume, and contact details for recruiting purposes during the retention period. I may request export or deletion at any time.";

export const APPLICATION_STAGES = Object.freeze([
  "APPLIED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
]);

export const STAGE_LABELS = Object.freeze({
  APPLIED: "Applied",
  UNDER_REVIEW: "Under review",
  SHORTLISTED: "Shortlisted",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  HIRED: "Hired",
  REJECTED: "Rejected",
  WITHDRAWN: "Withdrawn",
});

export function normalizePhone(raw) {
  if (!raw) return null;
  const digits = String(raw).replace(/\D+/g, "");
  return digits.length >= 7 ? digits : null;
}

export function getRetentionExpiryDate(days = Number(process.env.CANDIDATE_RETENTION_DAYS) || DEFAULT_RETENTION_DAYS) {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

export function createTrackingToken() {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, tokenHash: hashTrackingToken(token) };
}

export function hashTrackingToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

/**
 * Detects potential duplicate candidates within the same organization by email or normalized phone.
 */
export async function findDuplicateCandidates(prismaClient, organizationId, { email, phone, excludeId }) {
  const normalizedEmail = email?.trim().toLowerCase();
  const phoneNormalized = normalizePhone(phone);
  const orClauses = [];
  if (normalizedEmail) orClauses.push({ email: normalizedEmail });
  if (phoneNormalized) orClauses.push({ phoneNormalized });
  if (orClauses.length === 0) return [];

  return prismaClient.candidate.findMany({
    where: {
      organizationId,
      ...(excludeId ? { id: { not: excludeId } } : {}),
      OR: orClauses,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      location: true,
      createdAt: true,
    },
    take: 10,
  });
}

/**
 * Human-confirmed duplicate merge inside a single organization transaction.
 * Moves child records into `primaryId`, preserves history/notes, logs the merge, and removes `duplicateId`.
 */
export async function mergeCandidatesTransaction(prismaClient, { organizationId, primaryId, duplicateId, actorUserId }) {
  if (primaryId === duplicateId) {
    throw new AppError("VALIDATION_ERROR", "Choose two different candidate records to merge.", 400);
  }

  return prismaClient.$transaction(async (tx) => {
    const [primary, duplicate] = await Promise.all([
      tx.candidate.findFirst({ where: { id: primaryId, organizationId } }),
      tx.candidate.findFirst({ where: { id: duplicateId, organizationId } }),
    ]);

    if (!primary || !duplicate) {
      throw new AppError("NOT_FOUND", "Candidate record not found.", 404);
    }

    await tx.resume.updateMany({
      where: { organizationId, candidateId: duplicateId },
      data: { candidateId: primaryId, isPrimary: false },
    });
    await tx.candidateDocument.updateMany({
      where: { organizationId, candidateId: duplicateId },
      data: { candidateId: primaryId },
    });
    await tx.candidateEducation.updateMany({
      where: { organizationId, candidateId: duplicateId },
      data: { candidateId: primaryId },
    });
    await tx.candidateExperience.updateMany({
      where: { organizationId, candidateId: duplicateId },
      data: { candidateId: primaryId },
    });
    await tx.consentRecord.updateMany({
      where: { organizationId, candidateId: duplicateId },
      data: { candidateId: primaryId },
    });

    // Move non-conflicting skills & tags
    const [dupSkills, priSkills] = await Promise.all([
      tx.candidateSkill.findMany({ where: { organizationId, candidateId: duplicateId } }),
      tx.candidateSkill.findMany({ where: { organizationId, candidateId: primaryId } }),
    ]);
    const existingSkillIds = new Set(priSkills.map((s) => s.skillId));
    for (const s of dupSkills) {
      if (!existingSkillIds.has(s.skillId)) {
        await tx.candidateSkill.update({ where: { id: s.id }, data: { candidateId: primaryId } });
      }
    }

    const [dupTags, priTags] = await Promise.all([
      tx.candidateTag.findMany({ where: { organizationId, candidateId: duplicateId } }),
      tx.candidateTag.findMany({ where: { organizationId, candidateId: primaryId } }),
    ]);
    const existingTagIds = new Set(priTags.map((t) => t.tagId));
    for (const t of dupTags) {
      if (!existingTagIds.has(t.tagId)) {
        await tx.candidateTag.update({ where: { id: t.id }, data: { candidateId: primaryId } });
      }
    }

    // Move non-conflicting job applications
    const [dupApps, priApps] = await Promise.all([
      tx.application.findMany({ where: { organizationId, candidateId: duplicateId } }),
      tx.application.findMany({ where: { organizationId, candidateId: primaryId } }),
    ]);
    const existingJobIds = new Set(priApps.map((a) => a.jobId));
    for (const app of dupApps) {
      if (!existingJobIds.has(app.jobId)) {
        await tx.application.update({ where: { id: app.id }, data: { candidateId: primaryId } });
      }
    }

    // Fill blank contact fields on primary from duplicate
    await tx.candidate.update({
      where: { id: primaryId },
      data: {
        phone: primary.phone ?? duplicate.phone,
        phoneNormalized: primary.phoneNormalized ?? duplicate.phoneNormalized,
        location: primary.location ?? duplicate.location,
        totalExperienceYears: primary.totalExperienceYears ?? duplicate.totalExperienceYears,
      },
    });

    await tx.candidate.delete({ where: { id: duplicateId } });

    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId: actorUserId ?? null,
        action: "candidate.merged",
        targetType: "candidate",
        targetId: primaryId,
        metadata: { mergedCandidateId: duplicateId },
      },
    });

    return tx.candidate.findFirst({ where: { id: primaryId, organizationId } });
  });
}

/**
 * Full GDPR/privacy deletion:
 * Deletes every stored resume & document file from S3/R2 or local private storage,
 * removes all extracted text, embedding references, skills, notes, applications,
 * stage history, and consent records via cascade, and records an anonymized audit log.
 */
export async function deleteCandidateCompletely(
  prismaClient,
  { organizationId, candidateId, actorUserId = null, deleteFileFn = deleteStoredObjectSafe },
) {
  const candidate = await prismaClient.candidate.findFirst({
    where: { id: candidateId, organizationId },
    select: {
      id: true,
      resumes: { select: { id: true, storageKey: true, storageProvider: true } },
      documents: { select: { id: true, storageKey: true, storageProvider: true } },
    },
  });

  if (!candidate) {
    throw new AppError("NOT_FOUND", "Candidate not found.", 404);
  }

  const filesToDelete = [...candidate.resumes, ...candidate.documents];
  for (const file of filesToDelete) {
    await deleteFileFn({ key: file.storageKey, provider: file.storageProvider });
  }

  await prismaClient.$transaction(async (tx) => {
    // Explicitly clear extractedText and embeddingRef before cascading delete
    await tx.candidateProfile.updateMany({
      where: { organizationId, candidateId },
      data: { extractedText: null, embeddingRef: null },
    });
    await tx.resume.updateMany({
      where: { organizationId, candidateId },
      data: { extractedText: null },
    });

    await tx.candidate.delete({ where: { id: candidateId } });

    // Anonymized audit record (no name, email, phone, or file names retained)
    await tx.auditLog.create({
      data: {
        organizationId,
        actorUserId,
        action: "candidate.deleted",
        targetType: "candidate",
        targetId: candidateId,
        metadata: {
          deletedFilesCount: filesToDelete.length,
          reason: "privacy_deletion",
        },
      },
    });
  });

  return { deleted: true, id: candidateId, deletedFilesCount: filesToDelete.length };
}

/**
 * Neutralizes CSV formula injection (Excel/Sheets) and escapes RFC 4180 cells.
 */
export function escapeCsvCell(value) {
  let str = value == null ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

export function buildCandidatesCsv(candidates = []) {
  const header = [
    "ID",
    "Full Name",
    "Email",
    "Phone",
    "Location",
    "Experience (Years)",
    "Skills",
    "Tags",
    "Applications",
    "Retention Expires At",
    "Created At",
  ];

  const rows = candidates.map((c) => [
    c.id,
    c.fullName,
    c.email,
    c.phone ?? "",
    c.location ?? "",
    c.totalExperienceYears ?? "",
    (c.skills ?? []).map((s) => s.skill?.name ?? "").filter(Boolean).join("; "),
    (c.tags ?? []).map((t) => t.tag?.name ?? "").filter(Boolean).join("; "),
    (c.applications ?? []).length,
    c.retentionExpiresAt ? new Date(c.retentionExpiresAt).toISOString() : "",
    c.createdAt ? new Date(c.createdAt).toISOString() : "",
  ]);

  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(",")).join("\r\n") + "\r\n";
}
