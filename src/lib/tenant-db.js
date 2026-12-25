import { AppError } from "./api-response.js";

/**
 * Single tenant-scoped data access layer for pages, API routes, and background jobs.
 *
 * Security invariants:
 * 1. `organizationId` MUST come from a verified membership (or verified job record)
 *    — never directly from request bodies, query strings, or headers.
 * 2. Every query and mutation forcibly scopes `where` and `data` to `ctx.organizationId`.
 * 3. Cross-tenant ID lookups return `null` (or 404 NOT_FOUND on mutations), never 403,
 *    so callers cannot enumerate or guess another company's record IDs.
 */
export function createTenantDb(ctx, prismaClient) {
  const organizationId = ctx?.organizationId;
  if (!organizationId || typeof organizationId !== "string") {
    throw new AppError(
      "ORGANIZATION_REQUIRED",
      "A verified organization membership is required for this operation.",
      403,
    );
  }

  const db = prismaClient;

  /**
   * Forces `organizationId` onto any `where` clause so caller input can never widen scope.
   */
  const scopedWhere = (where = {}) => ({
    ...where,
    organizationId,
  });

  return {
    organizationId,

    organization: {
      async get() {
        return db.organization.findUnique({
          where: { id: organizationId },
          select: {
            id: true,
            name: true,
            slug: true,
            domain: true,
            settings: true,
            createdAt: true,
            updatedAt: true,
          },
        });
      },

      async update(data) {
        // Explicit allowlist: callers cannot overwrite id, createdAt, etc.
        const updateData = {};
        if (data.name !== undefined) updateData.name = data.name;
        if (data.slug !== undefined) updateData.slug = data.slug;
        if (data.domain !== undefined) updateData.domain = data.domain;
        if (data.settings !== undefined) updateData.settings = data.settings;

        return db.organization.update({
          where: { id: organizationId },
          data: updateData,
          select: {
            id: true,
            name: true,
            slug: true,
            domain: true,
            settings: true,
            createdAt: true,
            updatedAt: true,
          },
        });
      },
    },

    memberships: {
      async list() {
        return db.membership.findMany({
          where: scopedWhere(),
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                image: true,
                emailVerified: true,
                twoFactorEnabled: true,
                createdAt: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        });
      },

      async findById(memberId) {
        return db.membership.findFirst({
          where: scopedWhere({ id: memberId }),
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                image: true,
                emailVerified: true,
                twoFactorEnabled: true,
              },
            },
          },
        });
      },

      async findByUserId(userId) {
        return db.membership.findFirst({
          where: scopedWhere({ userId }),
        });
      },

      async countByRole(role) {
        return db.membership.count({
          where: scopedWhere({ role }),
        });
      },

      async updateRole(memberId, role) {
        const result = await db.membership.updateMany({
          where: scopedWhere({ id: memberId }),
          data: { role },
        });
        if (result.count === 0) {
          throw new AppError("NOT_FOUND", "Member not found.", 404);
        }
        return db.membership.findFirst({
          where: scopedWhere({ id: memberId }),
          include: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                twoFactorEnabled: true,
              },
            },
          },
        });
      },

      async remove(memberId) {
        const result = await db.membership.deleteMany({
          where: scopedWhere({ id: memberId }),
        });
        if (result.count === 0) {
          throw new AppError("NOT_FOUND", "Member not found.", 404);
        }
        return { deleted: true, id: memberId };
      },
    },

    invitations: {
      async list() {
        return db.invitation.findMany({
          where: scopedWhere(),
          select: {
            id: true,
            organizationId: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            createdAt: true,
            invitedBy: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        });
      },

      async findById(invitationId) {
        return db.invitation.findFirst({
          where: scopedWhere({ id: invitationId }),
          select: {
            id: true,
            organizationId: true,
            email: true,
            role: true,
            expiresAt: true,
            acceptedAt: true,
            revokedAt: true,
            createdAt: true,
          },
        });
      },

      async create(data) {
        // Explicit allowlist + forced organizationId (cannot create invite in another org).
        return db.invitation.create({
          data: {
            organizationId,
            email: data.email.toLowerCase(),
            role: data.role,
            tokenHash: data.tokenHash,
            invitedById: data.invitedById,
            expiresAt: data.expiresAt,
          },
          select: {
            id: true,
            organizationId: true,
            email: true,
            role: true,
            expiresAt: true,
            createdAt: true,
          },
        });
      },

      async revoke(invitationId) {
        const result = await db.invitation.updateMany({
          where: scopedWhere({
            id: invitationId,
            acceptedAt: null,
            revokedAt: null,
          }),
          data: { revokedAt: new Date() },
        });
        if (result.count === 0) {
          throw new AppError("NOT_FOUND", "Pending invitation not found.", 404);
        }
        return db.invitation.findFirst({
          where: scopedWhere({ id: invitationId }),
          select: {
            id: true,
            organizationId: true,
            email: true,
            role: true,
            expiresAt: true,
            revokedAt: true,
          },
        });
      },
    },

    auditLogs: {
      async list({ cursor, limit = 20 } = {}) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        return db.auditLog.findMany({
          where: scopedWhere(),
          take: safeLimit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          include: {
            actor: {
              select: {
                id: true,
                name: true,
                email: true,
              },
            },
          },
        });
      },

      async record(entry) {
        return db.auditLog.create({
          data: {
            organizationId,
            actorUserId: entry.actorUserId ?? ctx.userId ?? null,
            action: entry.action,
            targetType: entry.targetType,
            targetId: entry.targetId ?? null,
            metadata: entry.metadata ?? {},
            ipAddress: entry.ipAddress ?? null,
            userAgent: entry.userAgent ?? null,
          },
        });
      },
    },

    departments: {
      async list() {
        return db.department.findMany({
          where: scopedWhere(),
          orderBy: { name: "asc" },
          include: {
            _count: { select: { jobs: true } },
          },
        });
      },

      async findById(departmentId) {
        return db.department.findFirst({
          where: scopedWhere({ id: departmentId }),
        });
      },

      async create({ name, slug }) {
        return db.department.create({
          data: { organizationId, name, slug },
        });
      },
    },

    jobs: {
      async list({ status, departmentId, q, cursor, limit = 20 } = {}) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const search = q?.trim();
        return db.job.findMany({
          where: scopedWhere({
            ...(status ? { status } : {}),
            ...(departmentId ? { departmentId } : {}),
            ...(search
              ? {
                  title: {
                    contains: search,
                    mode: "insensitive",
                  },
                }
              : {}),
          }),
          take: safeLimit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          include: {
            department: { select: { id: true, name: true, slug: true } },
            locations: true,
            requirements: {
              include: { skill: { select: { id: true, name: true, slug: true } } },
            },
          },
        });
      },

      async findById(jobId) {
        return db.job.findFirst({
          where: scopedWhere({ id: jobId }),
          include: {
            department: { select: { id: true, name: true, slug: true } },
            locations: true,
            requirements: {
              include: { skill: { select: { id: true, name: true, slug: true } } },
            },
            versions: {
              orderBy: { version: "desc" },
              include: {
                createdBy: { select: { id: true, name: true, email: true } },
              },
            },
          },
        });
      },

      async remove(jobId) {
        const result = await db.job.deleteMany({
          where: scopedWhere({ id: jobId }),
        });
        if (result.count === 0) {
          throw new AppError("NOT_FOUND", "Job not found.", 404);
        }
        return { deleted: true, id: jobId };
      },
    },

    aiUsageLogs: {
      async list({ cursor, limit = 20 } = {}) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        return db.aiUsageLog.findMany({
          where: scopedWhere(),
          take: safeLimit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        });
      },
    },

    candidates: {
      async list({ q, skill, minExp, maxExp, tag, savedByUserId, cursor, limit = 20 } = {}) {
        const safeLimit = Math.min(Math.max(1, limit), 100);
        const search = q?.trim();
        const skillSlug = skill?.trim().toLowerCase();
        const tagSlug = tag?.trim().toLowerCase();
        return db.candidate.findMany({
          where: scopedWhere({
            ...(search
              ? {
                  OR: [
                    { fullName: { contains: search, mode: "insensitive" } },
                    { email: { contains: search, mode: "insensitive" } },
                    { location: { contains: search, mode: "insensitive" } },
                  ],
                }
              : {}),
            ...(skillSlug
              ? {
                  skills: {
                    some: {
                      skill: {
                        OR: [
                          { slug: { contains: skillSlug } },
                          { name: { contains: skillSlug, mode: "insensitive" } },
                        ],
                      },
                    },
                  },
                }
              : {}),
            ...(tagSlug
              ? {
                  tags: {
                    some: {
                      tag: { slug: tagSlug },
                    },
                  },
                }
              : {}),
            ...(minExp !== undefined && minExp !== null
              ? { totalExperienceYears: { gte: Number(minExp) } }
              : {}),
            ...(maxExp !== undefined && maxExp !== null
              ? {
                  AND: [{ totalExperienceYears: { lte: Number(maxExp) } }],
                }
              : {}),
            ...(savedByUserId
              ? { savedBy: { some: { userId: savedByUserId, organizationId } } }
              : {}),
          }),
          take: safeLimit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          include: {
            profile: {
              select: { headline: true, linkedinUrl: true, githubUrl: true, portfolioUrl: true },
            },
            skills: {
              include: { skill: { select: { id: true, name: true, slug: true } } },
            },
            tags: {
              include: { tag: { select: { id: true, name: true, slug: true, color: true } } },
            },
            resumes: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: {
                id: true,
                originalFileName: true,
                scanStatus: true,
                sizeBytes: true,
              },
            },
            applications: {
              select: {
                id: true,
                stage: true,
                job: { select: { id: true, title: true } },
              },
            },
            source: { select: { type: true, name: true } },
          },
        });
      },

      async findById(candidateId) {
        return db.candidate.findFirst({
          where: scopedWhere({ id: candidateId }),
          include: {
            profile: true,
            source: true,
            skills: {
              include: { skill: { select: { id: true, name: true, slug: true } } },
            },
            educations: { orderBy: { endYear: "desc" } },
            experiences: { orderBy: { startDate: "desc" } },
            resumes: { orderBy: { createdAt: "desc" } },
            documents: { orderBy: { createdAt: "desc" } },
            tags: {
              include: { tag: { select: { id: true, name: true, slug: true, color: true } } },
            },
            consents: { orderBy: { grantedAt: "desc" } },
            savedBy: {
              where: { organizationId },
              select: { userId: true },
            },
            applications: {
              orderBy: { appliedAt: "desc" },
              include: {
                job: { select: { id: true, title: true, slug: true, status: true } },
                stageHistory: {
                  orderBy: { changedAt: "desc" },
                  include: { changedBy: { select: { id: true, name: true, email: true } } },
                },
                notes: {
                  orderBy: { createdAt: "desc" },
                  include: { author: { select: { id: true, name: true, email: true } } },
                },
              },
            },
          },
        });
      },
    },

    applications: {
      async list({ jobId, stage, cursor, limit = 100 } = {}) {
        const safeLimit = Math.min(Math.max(1, limit), 200);
        return db.application.findMany({
          where: scopedWhere({
            ...(jobId ? { jobId } : {}),
            ...(stage ? { stage } : {}),
          }),
          take: safeLimit + 1,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          include: {
            candidate: {
              select: {
                id: true,
                fullName: true,
                email: true,
                location: true,
                totalExperienceYears: true,
                skills: {
                  take: 5,
                  include: { skill: { select: { name: true, slug: true } } },
                },
              },
            },
            job: { select: { id: true, title: true, slug: true, status: true } },
            stageHistory: {
              orderBy: { changedAt: "desc" },
              take: 3,
            },
          },
        });
      },

      async findById(applicationId) {
        return db.application.findFirst({
          where: scopedWhere({ id: applicationId }),
          include: {
            candidate: { select: { id: true, fullName: true, email: true } },
            job: { select: { id: true, title: true } },
            stageHistory: {
              orderBy: { changedAt: "desc" },
              include: { changedBy: { select: { id: true, name: true, email: true } } },
            },
            notes: {
              orderBy: { createdAt: "desc" },
              include: { author: { select: { id: true, name: true, email: true } } },
            },
          },
        });
      },
    },

    tags: {
      async list() {
        return db.tag.findMany({
          where: scopedWhere(),
          orderBy: { name: "asc" },
        });
      },
    },
  };
}

/**
 * Helper for BullMQ background jobs to obtain a verified tenant-scoped DB handle.
 * Rejects jobs whose organizationId does not exist in the database.
 */
export async function forOrganizationJob(organizationId, prismaClient) {
  if (!organizationId || typeof organizationId !== "string") {
    throw new AppError("INVALID_JOB_TENANT", "Background job missing organizationId.", 400);
  }
  const org = await prismaClient.organization.findUnique({
    where: { id: organizationId },
    select: { id: true },
  });
  if (!org) {
    throw new AppError("NOT_FOUND", "Organization for background job not found.", 404);
  }
  return createTenantDb({ organizationId, userId: null }, prismaClient);
}
