import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import {
  deleteCandidateCompletely,
  findDuplicateCandidates,
  normalizePhone,
} from "@/lib/candidates";
import { db } from "@/lib/db";
import { slugifyText } from "@/lib/jobs";
import { PERMISSIONS } from "@/lib/permissions";
import { deduplicateSkills, upsertNormalizedSkills } from "@/lib/skills";
import { createPreviewUrl } from "@/lib/storage";
import { updateCandidateSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function GET(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_READ_ALL,
      request.headers,
    );
    const candidate = await tenantDb.candidates.findById(id);
    if (!candidate) {
      throw new AppError("NOT_FOUND", "Candidate not found.", 404);
    }

    const resumes = await Promise.all(
      candidate.resumes.map(async (r) => ({
        ...r,
        previewUrl: await createPreviewUrl(r, 300),
      })),
    );
    const documents = await Promise.all(
      candidate.documents.map(async (d) => ({
        ...d,
        previewUrl: await createPreviewUrl(d, 300),
      })),
    );

    const duplicates = await findDuplicateCandidates(db, actor.organizationId, {
      email: candidate.email,
      phone: candidate.phone,
      excludeId: candidate.id,
    });

    const activity = await db.auditLog.findMany({
      where: {
        organizationId: actor.organizationId,
        targetType: "candidate",
        targetId: candidate.id,
      },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { actor: { select: { name: true, email: true } } },
    });

    return apiSuccess(
      {
        candidate: {
          ...candidate,
          resumes,
          documents,
          saved: candidate.savedBy.some((s) => s.userId === actor.userId),
        },
        duplicates,
        activity,
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function PATCH(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = updateCandidateSchema.parse(await request.json());

    const existing = await tenantDb.candidates.findById(id);
    if (!existing) {
      throw new AppError("NOT_FOUND", "Candidate not found.", 404);
    }

    await db.$transaction(async (tx) => {
      await tx.candidate.update({
        where: { id: existing.id },
        data: {
          ...(body.fullName !== undefined ? { fullName: body.fullName } : {}),
          ...(body.email !== undefined ? { email: body.email } : {}),
          ...(body.phone !== undefined
            ? { phone: body.phone || null, phoneNormalized: normalizePhone(body.phone) }
            : {}),
          ...(body.location !== undefined ? { location: body.location || null } : {}),
          ...(body.totalExperienceYears !== undefined
            ? { totalExperienceYears: body.totalExperienceYears }
            : {}),
        },
      });

      const hasProfileUpdate =
        body.headline !== undefined ||
        body.summary !== undefined ||
        body.portfolioUrl !== undefined ||
        body.githubUrl !== undefined ||
        body.linkedinUrl !== undefined ||
        body.websiteUrl !== undefined;

      if (hasProfileUpdate) {
        await tx.candidateProfile.upsert({
          where: { candidateId: existing.id },
          update: {
            ...(body.headline !== undefined ? { headline: body.headline || null } : {}),
            ...(body.summary !== undefined ? { summary: body.summary || null } : {}),
            ...(body.portfolioUrl !== undefined ? { portfolioUrl: body.portfolioUrl || null } : {}),
            ...(body.githubUrl !== undefined ? { githubUrl: body.githubUrl || null } : {}),
            ...(body.linkedinUrl !== undefined ? { linkedinUrl: body.linkedinUrl || null } : {}),
            ...(body.websiteUrl !== undefined ? { websiteUrl: body.websiteUrl || null } : {}),
          },
          create: {
            organizationId: actor.organizationId,
            candidateId: existing.id,
            headline: body.headline || null,
            summary: body.summary || null,
            portfolioUrl: body.portfolioUrl || null,
            githubUrl: body.githubUrl || null,
            linkedinUrl: body.linkedinUrl || null,
            websiteUrl: body.websiteUrl || null,
          },
        });
      }

      if (body.skills !== undefined) {
        const list = deduplicateSkills(body.skills);
        const skillMap = await upsertNormalizedSkills(
          tx,
          list.map((s) => s.name),
        );
        await tx.candidateSkill.deleteMany({
          where: { organizationId: actor.organizationId, candidateId: existing.id },
        });
        for (const s of list) {
          await tx.candidateSkill.create({
            data: {
              organizationId: actor.organizationId,
              candidateId: existing.id,
              skillId: skillMap.get(s.slug).id,
            },
          });
        }
      }

      if (body.tags !== undefined) {
        await tx.candidateTag.deleteMany({
          where: { organizationId: actor.organizationId, candidateId: existing.id },
        });
        for (const rawTag of body.tags) {
          const slug = slugifyText(rawTag);
          if (!slug) continue;
          const tag = await tx.tag.upsert({
            where: { organizationId_slug: { organizationId: actor.organizationId, slug } },
            update: {},
            create: { organizationId: actor.organizationId, name: rawTag.trim(), slug },
          });
          await tx.candidateTag.create({
            data: {
              organizationId: actor.organizationId,
              candidateId: existing.id,
              tagId: tag.id,
            },
          });
        }
      }

      if (body.education) {
        await tx.candidateEducation.create({
          data: {
            organizationId: actor.organizationId,
            candidateId: existing.id,
            institution: body.education.institution,
            degree: body.education.degree || null,
            fieldOfStudy: body.education.fieldOfStudy || null,
            startYear: body.education.startYear ?? null,
            endYear: body.education.endYear ?? null,
          },
        });
      }

      if (body.experience) {
        await tx.candidateExperience.create({
          data: {
            organizationId: actor.organizationId,
            candidateId: existing.id,
            company: body.experience.company,
            title: body.experience.title,
            location: body.experience.location || null,
            isCurrent: body.experience.isCurrent,
            description: body.experience.description || null,
          },
        });
      }

      if (body.saved !== undefined) {
        if (body.saved) {
          await tx.savedCandidate.upsert({
            where: { userId_candidateId: { userId: actor.userId, candidateId: existing.id } },
            update: {},
            create: {
              organizationId: actor.organizationId,
              userId: actor.userId,
              candidateId: existing.id,
            },
          });
        } else {
          await tx.savedCandidate.deleteMany({
            where: { organizationId: actor.organizationId, userId: actor.userId, candidateId: existing.id },
          });
        }
      }
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "candidate.updated",
      targetType: "candidate",
      targetId: existing.id,
      metadata: { fields: Object.keys(body) },
      ipAddress,
      userAgent,
    });

    const updated = await tenantDb.candidates.findById(existing.id);
    return apiSuccess({ candidate: updated }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function DELETE(request, context) {
  const requestId = getRequestId(request.headers);
  try {
    const { id } = await context.params;
    const { actor } = await requirePermission(PERMISSIONS.CANDIDATES_DELETE, request.headers);

    const result = await deleteCandidateCompletely(db, {
      organizationId: actor.organizationId,
      candidateId: id,
      actorUserId: actor.userId,
    });

    return apiSuccess(result, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
