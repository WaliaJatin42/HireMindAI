import crypto from "node:crypto";
import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import {
  CONSENT_NOTICE_TEXT,
  CONSENT_NOTICE_VERSION,
  findDuplicateCandidates,
  getRetentionExpiryDate,
} from "@/lib/candidates";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { putStoredObject } from "@/lib/storage";
import { MAX_BULK_UPLOAD_FILES, validateResumeUpload } from "@/lib/upload-security";

function inferEmailFromText(text, fallbackIndex) {
  const match = text?.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  if (match) return match[0].toLowerCase();
  return `uploaded-${Date.now()}-${fallbackIndex}@pending.local`;
}

function inferNameFromFileName(fileName) {
  return (
    fileName
      .replace(/\.[^.]+$/, "")
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 100) || "Uploaded Candidate"
  );
}

/**
 * Single & bulk resume upload (1-20 files).
 * Performs extension, MIME, size (5 MB), magic-byte signature, and malware checks.
 */
export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );

    const formData = await request.formData();
    const candidateId = formData.get("candidateId")?.toString().trim() || null;
    const files = formData
      .getAll("files")
      .concat(formData.getAll("file"))
      .filter((entry) => entry && typeof entry.arrayBuffer === "function");

    if (files.length === 0) {
      throw new AppError("VALIDATION_ERROR", "Attach at least one resume file.", 400);
    }
    if (files.length > MAX_BULK_UPLOAD_FILES) {
      throw new AppError(
        "TOO_MANY_FILES",
        `Upload at most ${MAX_BULK_UPLOAD_FILES} files per batch.`,
        400,
      );
    }

    // If attaching to an existing candidate, verify tenant ownership first (404 otherwise).
    if (candidateId) {
      const existing = await tenantDb.candidates.findById(candidateId);
      if (!existing) {
        throw new AppError("NOT_FOUND", "Candidate not found.", 404);
      }
    }

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    const results = [];

    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      try {
        const validated = await validateResumeUpload(file);
        const storageKey = `${actor.organizationId}/resumes/${crypto.randomUUID()}${validated.ext}`;
        const stored = await putStoredObject({
          key: storageKey,
          buffer: validated.buffer,
          contentType: validated.mimeType,
        });

        let targetCandidateId = candidateId;
        let duplicates = [];

        if (!targetCandidateId) {
          const email = inferEmailFromText(validated.extractedText, i);
          const fullName = inferNameFromFileName(validated.originalFileName);
          duplicates = email.endsWith("@pending.local")
            ? []
            : await findDuplicateCandidates(db, actor.organizationId, { email });

          const retentionExpiresAt = getRetentionExpiryDate();
          const source = await db.candidateSource.upsert({
            where: {
              organizationId_type_name: {
                organizationId: actor.organizationId,
                type: files.length > 1 ? "BULK_UPLOAD" : "MANUAL",
                name: files.length > 1 ? "Bulk resume upload" : "Resume upload",
              },
            },
            update: {},
            create: {
              organizationId: actor.organizationId,
              type: files.length > 1 ? "BULK_UPLOAD" : "MANUAL",
              name: files.length > 1 ? "Bulk resume upload" : "Resume upload",
            },
          });

          const createdCandidate = await db.candidate.create({
            data: {
              organizationId: actor.organizationId,
              fullName,
              email,
              sourceId: source.id,
              retentionExpiresAt,
              profile: {
                create: {
                  organizationId: actor.organizationId,
                  extractedText: validated.extractedText,
                },
              },
              consents: {
                create: {
                  organizationId: actor.organizationId,
                  type: "DATA_PROCESSING",
                  granted: true,
                  noticeVersion: CONSENT_NOTICE_VERSION,
                  noticeText: CONSENT_NOTICE_TEXT,
                  ipAddress,
                  userAgent,
                  retentionUntil: retentionExpiresAt,
                },
              },
            },
          });
          targetCandidateId = createdCandidate.id;
        }

        const resume = await db.resume.create({
          data: {
            organizationId: actor.organizationId,
            candidateId: targetCandidateId,
            storageKey: stored.key,
            storageProvider: stored.provider,
            originalFileName: validated.originalFileName,
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            checksumSha256: validated.checksumSha256,
            scanStatus: validated.scanStatus,
            scanDetail: validated.scanDetail,
            extractedText: validated.extractedText,
            isPrimary: true,
            uploadedById: actor.userId,
          },
          select: {
            id: true,
            candidateId: true,
            originalFileName: true,
            sizeBytes: true,
            scanStatus: true,
            checksumSha256: true,
          },
        });

        await tenantDb.auditLogs.record({
          action: "resume.uploaded",
          targetType: "resume",
          targetId: resume.id,
          metadata: {
            candidateId: targetCandidateId,
            sizeBytes: validated.sizeBytes,
            scanStatus: validated.scanStatus,
          },
          ipAddress,
          userAgent,
        });

        results.push({
          fileName: validated.originalFileName,
          ok: true,
          candidateId: targetCandidateId,
          resumeId: resume.id,
          scanStatus: resume.scanStatus,
          duplicates,
        });
      } catch (err) {
        results.push({
          fileName: file?.name || `file-${i + 1}`,
          ok: false,
          code: err?.code || "UPLOAD_FAILED",
          error: err?.message || "Upload failed.",
        });
      }
    }

    const uploadedCount = results.filter((r) => r.ok).length;
    return apiSuccess(
      {
        uploadedCount,
        failedCount: results.length - uploadedCount,
        results,
      },
      uploadedCount > 0 ? 201 : 400,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
