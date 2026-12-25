import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { ORG_ROLES, PLATFORM_ROLES } from "@/lib/permissions";
import { createOrganizationSchema } from "@/features/organizations/schemas/org-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });

    const organizations = actor.memberships.map((m) => ({
      id: m.organization.id,
      name: m.organization.name,
      slug: m.organization.slug,
      domain: m.organization.domain,
      role: m.role,
      active: m.organizationId === actor.organizationId,
    }));

    return apiSuccess(
      {
        organizations,
        activeOrganizationId: actor.organizationId,
        mfaRequired: actor.mfaRequired,
        twoFactorEnabled: actor.twoFactorEnabled,
        currentUser: {
          id: actor.userId,
          name: actor.user?.name || actor.user?.email || "Account",
          email: actor.user?.email || "",
        },
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const actor = await getAuthContext(request.headers, {
      allowMissingOrg: true,
      allowMfaPending: true,
    });

    if (actor.platformRole === PLATFORM_ROLES.CANDIDATE) {
      throw new AppError("FORBIDDEN", "Candidate accounts cannot create organizations.", 403);
    }

    const body = createOrganizationSchema.parse(await request.json());
    const domain = body.domain || null;
    const { ipAddress, userAgent } = getRequestMetadata(request.headers);

    const existing = await db.organization.findUnique({
      where: { slug: body.slug },
      select: { id: true },
    });
    if (existing) {
      throw new AppError("SLUG_TAKEN", "That organization URL slug is already in use.", 409);
    }

    const result = await db.$transaction(async (tx) => {
      const organization = await tx.organization.create({
        data: {
          name: body.name,
          slug: body.slug,
          domain,
        },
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

      const membership = await tx.membership.create({
        data: {
          organizationId: organization.id,
          userId: actor.userId,
          role: ORG_ROLES.OWNER,
        },
      });

      await tx.session.update({
        where: { id: actor.sessionId },
        data: { activeOrganizationId: organization.id },
      });

      await tx.auditLog.create({
        data: {
          organizationId: organization.id,
          actorUserId: actor.userId,
          action: "organization.created",
          targetType: "organization",
          targetId: organization.id,
          metadata: { slug: organization.slug, creatorRole: ORG_ROLES.OWNER },
          ipAddress,
          userAgent,
        },
      });

      return { organization, membership };
    });

    return apiSuccess(
      {
        organization: result.organization,
        role: result.membership.role,
        mfaSetupRequired: !actor.twoFactorEnabled,
      },
      201,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
