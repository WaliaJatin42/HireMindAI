import {
  apiCursorList,
  apiError,
  apiSuccess,
  AppError,
  cursorPaginationSchema,
  getRequestId,
} from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import {
  CONSENT_NOTICE_TEXT,
  CONSENT_NOTICE_VERSION,
  findDuplicateCandidates,
  getRetentionExpiryDate,
  normalizePhone,
} from "@/lib/candidates";
import { db } from "@/lib/db";
import { slugifyText } from "@/lib/jobs";
import { PERMISSIONS } from "@/lib/permissions";
import { deduplicateSkills, upsertNormalizedSkills } from "@/lib/skills";
import { createCandidateSchema } from "@/features/candidates/schemas/candidate-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_READ_ALL,
      request.headers,
    );
    const url = new URL(request.url);
    const pagination = cursorPaginationSchema.parse({
      cursor: url.searchParams.get("cursor") || undefined,
      limit: url.searchParams.get("limit") || undefined,
    });

    const minExpRaw = url.searchParams.get("minExp");
    const maxExpRaw = url.searchParams.get("maxExp");
    const items = await tenantDb.candidates.list({
      q: url.searchParams.get("q") || undefined,
      skill: url.searchParams.get("skill") || undefined,
      tag: url.searchParams.get("tag") || undefined,
      minExp: minExpRaw !== null && minExpRaw !== "" ? Number(minExpRaw) : undefined,
      maxExp: maxExpRaw !== null && maxExpRaw !== "" ? Number(maxExpRaw) : undefined,
      savedByUserId: url.searchParams.get("savedOnly") === "1" ? actor.userId : undefined,
      cursor: pagination.cursor,
      limit: pagination.limit,
    });

    return apiCursorList(items, pagination.limit, (item) => item.id, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.CANDIDATES_MANAGE,
      request.headers,
    );
    const body = createCandidateSchema.parse(await request.json());

    if (!body.consentGranted) {
      throw new AppError(
        "CONSENT_REQUIRED",
        "Candidate data processing consent must be recorded before creating a record.",
        400,
      );
    }

    const duplicates = await findDuplicateCandidates(db, actor.organizationId, {
      email: body.email,
      phone: body.phone,
    });
    if (duplicates.length > 0 && !body.allowDuplicate) {
      return apiSuccess(
        {
          duplicateWarning: true,
          duplicates,
        },
        409,
        requestId,
      );
    }

    const retentionExpiresAt = getRetentionExpiryDate();
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    const skillsList = deduplicateSkills(body.skills);

    const candidate = await db.$transaction(async (tx) => {
      const source = await tx.candidateSource.upsert({
        where: {
          organizationId_type_name: {
            organizationId: actor.organizationId,
            type: "MANUAL",
            name: "Manual entry",
          },
        },
        update: {},
        create: {
          organizationId: actor.organizationId,
          type: "MANUAL",
          name: "Manual entry",
        },
      });

      const skillMap = await upsertNormalizedSkills(
        tx,
        skillsList.map((s) => s.name),
      );

      const created = await tx.candidate.create({
        data: {
          organizationId: actor.organizationId,
          fullName: body.fullName,
          email: body.email,
          phone: body.phone || null,
          phoneNormalized: normalizePhone(body.phone),
          location: body.location || null,
          totalExperienceYears: body.totalExperienceYears ?? null,
          sourceId: source.id,
          retentionExpiresAt,
          profile: {
            create: {
              organizationId: actor.organizationId,
              headline: body.headline || null,
              summary: body.summary || null,
              portfolioUrl: body.portfolioUrl || null,
              githubUrl: body.githubUrl || null,
              linkedinUrl: body.linkedinUrl || null,
            },
          },
          skills: {
            create: skillsList.map((s) => ({
              organizationId: actor.organizationId,
              skillId: skillMap.get(s.slug).id,
            })),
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

      for (const rawTag of body.tags) {
        const slug = slugifyText(rawTag);
        if (!slug) continue;
        const tag = await tx.tag.upsert({
          where: { organizationId_slug: { organizationId: actor.organizationId, slug } },
          update: {},
          create: { organizationId: actor.organizationId, name: rawTag.trim(), slug },
        });
        await tx.candidateTag.upsert({
          where: { candidateId_tagId: { candidateId: created.id, tagId: tag.id } },
          update: {},
          create: { organizationId: actor.organizationId, candidateId: created.id, tagId: tag.id },
        });
      }

      return created;
    });

    await tenantDb.auditLogs.record({
      action: "candidate.created",
      targetType: "candidate",
      targetId: candidate.id,
      metadata: { duplicateOverride: duplicates.length > 0 },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ candidate }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
