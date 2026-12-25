import "server-only";
import { headers } from "next/headers";
import { AppError } from "@/lib/api-response";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  assertMfaSatisfied,
  assertPermission,
  PERMISSIONS,
  PLATFORM_ROLES,
  requiresMfa,
} from "@/lib/permissions";
import { createTenantDb } from "@/lib/tenant-db";

/**
 * Resolves the verified authenticated actor and active organization membership.
 *
 * Security rule: organizationId is ALWAYS derived from the authenticated user's
 * verified database membership (never from request bodies, query params, or headers).
 */
export async function getAuthContext(requestHeaders, options = {}) {
  const { allowMissingOrg = false, allowMfaPending = false } = options;
  const resolvedHeaders = requestHeaders ?? (await headers());
  const sessionResult = await auth.api.getSession({ headers: resolvedHeaders });

  if (!sessionResult?.user || !sessionResult?.session) {
    throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
  }

  // Re-read authoritative user flags directly from the DB so role/MFA changes apply immediately.
  const user = await db.user.findUnique({
    where: { id: sessionResult.user.id },
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      emailVerified: true,
      platformRole: true,
      twoFactorEnabled: true,
    },
  });

  if (!user) {
    throw new AppError("UNAUTHORIZED", "Account no longer exists.", 401);
  }

  const memberships =
    user.platformRole === PLATFORM_ROLES.CANDIDATE
      ? []
      : await db.membership.findMany({
          where: { userId: user.id },
          include: {
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
                domain: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        });

  // Never trust an activeOrganizationId unless a verified membership exists for this user.
  const requestedActiveOrgId = sessionResult.session.activeOrganizationId;
  let activeMembership =
    memberships.find((m) => m.organizationId === requestedActiveOrgId) ?? memberships[0] ?? null;

  if (!activeMembership && !allowMissingOrg) {
    throw new AppError(
      "ORGANIZATION_REQUIRED",
      "Create or join an organization to continue.",
      403,
    );
  }

  // Keep the session's activeOrganizationId in sync when an old org was revoked/deleted.
  if (activeMembership && activeMembership.organizationId !== requestedActiveOrgId) {
    await db.session.update({
      where: { id: sessionResult.session.id },
      data: { activeOrganizationId: activeMembership.organizationId },
    });
  }

  const actor = {
    userId: user.id,
    user,
    sessionId: sessionResult.session.id,
    platformRole: user.platformRole,
    twoFactorEnabled: user.twoFactorEnabled,
    organizationId: activeMembership?.organizationId ?? null,
    organization: activeMembership?.organization ?? null,
    orgRole: activeMembership?.role ?? null,
    membershipId: activeMembership?.id ?? null,
    memberships,
    mfaRequired: requiresMfa({
      platformRole: user.platformRole,
      orgRole: activeMembership?.role ?? null,
    }),
  };

  if (!allowMfaPending) {
    assertMfaSatisfied(actor);
  }

  return actor;
}

/**
 * Single permission + tenant DB guard for API routes and Server Components.
 */
export async function requirePermission(permission, requestHeaders, options = {}) {
  const actor = await getAuthContext(requestHeaders, options);
  assertPermission(actor, permission);

  const tenantDb = actor.organizationId ? createTenantDb(actor, db) : null;
  return { actor, tenantDb };
}

/**
 * Guard exclusively for platform-level Super Admin operations (kept separate from company roles).
 */
export async function requirePlatformAdmin(requestHeaders) {
  const actor = await getAuthContext(requestHeaders, { allowMissingOrg: true });
  assertPermission(actor, PERMISSIONS.PLATFORM_MANAGE);
  return actor;
}
