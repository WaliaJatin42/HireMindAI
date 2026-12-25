import crypto from "node:crypto";
import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import {
  CONSENT_NOTICE_TEXT,
  CONSENT_NOTICE_VERSION,
  createTrackingToken,
  getRetentionExpiryDate,
  normalizePhone,
} from "@/lib/candidates";
import { db } from "@/lib/db";
import { sendApplicationConfirmationEmail } from "@/lib/email";
import { logger } from "@/lib/logger";
import { putStoredObject } from "@/lib/storage";
import { validateResumeUpload } from "@/lib/upload-security";

/**
 * Public career page application submission.
 * Requires privacy consent, validates & scans resume, stores file privately,
 * creates candidate + application + stage history + consent record, and sends
 * a secure status-tracking link by email.
 */
export async function POST(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { orgSlug, jobSlug } = await context.params;
    const organization = await db.organization.findUnique({
      where: { slug: orgSlug },
      select: { id: true, name: true, slug: true },
    });
    if (!organization) {
      throw new AppError("NOT_FOUND", "Organization not found.", 404);
    }

    const now = new Date();
    const job = await db.job.findFirst({
      where: {
        organizationId: organization.id,
        slug: jobSlug,
        status: "PUBLISHED",
        OR: [{ deadline: null }, { deadline: { gte: now } }],
      },
      select: { id: true, title: true, slug: true },
    });
    if (!job) {
      throw new AppError("NOT_FOUND", "Open role not found.", 404);
    }

    const formData = await request.formData();
    const fullName = formData.get("fullName")?.toString().trim() ?? "";
    const email = formData.get("email")?.toString().trim().toLowerCase() ?? "";
    const phone = formData.get("phone")?.toString().trim() || null;
    const location = formData.get("location")?.toString().trim() || null;
    const expRaw = formData.get("totalExperienceYears")?.toString().trim();
    const totalExperienceYears = expRaw ? Number(expRaw) : null;
    const linkedinUrl = formData.get("linkedinUrl")?.toString().trim() || null;
    const githubUrl = formData.get("githubUrl")?.toString().trim() || null;
    const portfolioUrl = formData.get("portfolioUrl")?.toString().trim() || null;
    const coverNote = formData.get("coverNote")?.toString().trim() || null;
    const consentGranted = formData.get("consent") === "true" || formData.get("consent") === "on";
    const resumeFile = formData.get("resume");

    if (fullName.length < 2) {
      throw new AppError("VALIDATION_ERROR", "Full name is required.", 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError("VALIDATION_ERROR", "Enter a valid email address.", 400);
    }
    if (!consentGranted) {
      throw new AppError(
        "CONSENT_REQUIRED",
        "You must accept the privacy consent notice to submit your application.",
        400,
      );
    }
    if (!resumeFile || typeof resumeFile.arrayBuffer !== "function") {
      throw new AppError("VALIDATION_ERROR", "Please attach your resume (PDF, DOC, DOCX, or TXT).", 400);
    }

    const validatedFile = await validateResumeUpload(resumeFile);
    const storageKey = `${organization.id}/resumes/${crypto.randomUUID()}${validatedFile.ext}`;
    const stored = await putStoredObject({
      key: storageKey,
      buffer: validatedFile.buffer,
      contentType: validatedFile.mimeType,
    });

    const retentionExpiresAt = getRetentionExpiryDate();
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    const { token: trackingToken, tokenHash } = createTrackingToken();

    const result = await db.$transaction(async (tx) => {
      const source = await tx.candidateSource.upsert({
        where: {
          organizationId_type_name: {
            organizationId: organization.id,
            type: "CAREER_PAGE",
            name: "Public career page",
          },
        },
        update: {},
        create: {
          organizationId: organization.id,
          type: "CAREER_PAGE",
          name: "Public career page",
        },
      });

      // Reuse existing candidate in same org only if exact email matches, otherwise create new
      let candidate = await tx.candidate.findFirst({
        where: { organizationId: organization.id, email },
      });

      if (!candidate) {
        candidate = await tx.candidate.create({
          data: {
            organizationId: organization.id,
            fullName,
            email,
            phone,
            phoneNormalized: normalizePhone(phone),
            location,
            totalExperienceYears: Number.isFinite(totalExperienceYears) ? totalExperienceYears : null,
            sourceId: source.id,
            retentionExpiresAt,
            profile: {
              create: {
                organizationId: organization.id,
                linkedinUrl,
                githubUrl,
                portfolioUrl,
                extractedText: validatedFile.extractedText,
              },
            },
          },
        });
      }

      const duplicateApp = await tx.application.findUnique({
        where: { candidateId_jobId: { candidateId: candidate.id, jobId: job.id } },
        select: { id: true },
      });
      if (duplicateApp) {
        throw new AppError("ALREADY_APPLIED", "You have already applied for this role.", 409);
      }

      await tx.resume.create({
        data: {
          organizationId: organization.id,
          candidateId: candidate.id,
          storageKey: stored.key,
          storageProvider: stored.provider,
          originalFileName: validatedFile.originalFileName,
          mimeType: validatedFile.mimeType,
          sizeBytes: validatedFile.sizeBytes,
          checksumSha256: validatedFile.checksumSha256,
          scanStatus: validatedFile.scanStatus,
          scanDetail: validatedFile.scanDetail,
          extractedText: validatedFile.extractedText,
          isPrimary: true,
        },
      });

      await tx.consentRecord.create({
        data: {
          organizationId: organization.id,
          candidateId: candidate.id,
          type: "DATA_PROCESSING",
          granted: true,
          noticeVersion: CONSENT_NOTICE_VERSION,
          noticeText: CONSENT_NOTICE_TEXT,
          ipAddress,
          userAgent,
          retentionUntil: retentionExpiresAt,
        },
      });

      const application = await tx.application.create({
        data: {
          organizationId: organization.id,
          candidateId: candidate.id,
          jobId: job.id,
          stage: "APPLIED",
          sourceId: source.id,
          coverNote,
          trackingTokenHash: tokenHash,
        },
      });

      await tx.applicationStageHistory.create({
        data: {
          organizationId: organization.id,
          applicationId: application.id,
          fromStage: null,
          toStage: "APPLIED",
          reason: "Submitted via public career page",
        },
      });

      await tx.auditLog.create({
        data: {
          organizationId: organization.id,
          action: "application.submitted_public",
          targetType: "candidate",
          targetId: candidate.id,
          metadata: { applicationId: application.id, jobId: job.id },
          ipAddress,
          userAgent,
        },
      });

      return { applicationId: application.id };
    });

    const baseUrl =
      process.env.NEXT_PUBLIC_APP_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const trackingUrl = `${baseUrl.replace(/\/$/, "")}/applications/track/${encodeURIComponent(trackingToken)}`;

    // Do not fail the submitted application if the email provider rejects a test address.
    try {
      await sendApplicationConfirmationEmail({
        to: email,
        candidateName: fullName,
        orgName: organization.name,
        jobTitle: job.title,
        trackingUrl,
      });
    } catch (emailErr) {
      logger.warn(
        { err: emailErr, applicationId: result.applicationId },
        "Failed to send application confirmation email",
      );
    }

    return apiSuccess(
      {
        submitted: true,
        applicationId: result.applicationId,
        message: "Application submitted. Check your email for your private status tracking link.",
      },
      201,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
