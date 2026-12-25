import { AppError } from "./api-response.js";

/**
 * Platform roles are kept strictly separate from company membership roles.
 * Candidates are NOT company members; Super Admins manage the platform.
 */
export const PLATFORM_ROLES = Object.freeze({
  USER: "USER",
  CANDIDATE: "CANDIDATE",
  SUPER_ADMIN: "SUPER_ADMIN",
});

/**
 * Organization membership roles (defined in code).
 */
export const ORG_ROLES = Object.freeze({
  OWNER: "OWNER",
  HR_ADMIN: "HR_ADMIN",
  RECRUITER: "RECRUITER",
  HIRING_MANAGER: "HIRING_MANAGER",
  INTERVIEWER: "INTERVIEWER",
});

export const ORG_ROLE_LIST = Object.freeze(Object.values(ORG_ROLES));

export const ROLE_LABELS = Object.freeze({
  [PLATFORM_ROLES.SUPER_ADMIN]: "Super Admin",
  [PLATFORM_ROLES.CANDIDATE]: "Candidate",
  [ORG_ROLES.OWNER]: "Owner",
  [ORG_ROLES.HR_ADMIN]: "HR Admin",
  [ORG_ROLES.RECRUITER]: "Recruiter",
  [ORG_ROLES.HIRING_MANAGER]: "Hiring Manager",
  [ORG_ROLES.INTERVIEWER]: "Interviewer",
});

/**
 * Permission catalog used by every page, API route, and background job.
 */
export const PERMISSIONS = Object.freeze({
  // Platform-level (Super Admin only; never granted by company role)
  PLATFORM_MANAGE: "platform:manage",

  // Organization & billing
  ORG_READ: "org:read",
  ORG_UPDATE: "org:update",
  BILLING_MANAGE: "billing:manage",

  // Team, roles & invitations
  MEMBERS_READ: "members:read",
  MEMBERS_MANAGE: "members:manage",
  ROLES_ASSIGN_OWNER: "roles:assign_owner",
  INVITATIONS_MANAGE: "invitations:manage",

  // Security & audit
  AUDIT_READ: "audit:read",

  // Recruiting domain permissions
  JOBS_READ: "jobs:read",
  JOBS_MANAGE: "jobs:manage",
  CANDIDATES_READ_ALL: "candidates:read_all",
  CANDIDATES_READ_SHORTLISTED_ASSIGNED: "candidates:read_shortlisted_assigned",
  CANDIDATES_MANAGE: "candidates:manage",
  CANDIDATES_EXPORT: "candidates:export",
  CANDIDATES_DELETE: "candidates:delete",
  INTERVIEWS_READ_ASSIGNED: "interviews:read_assigned",
  FEEDBACK_WRITE_OWN: "feedback:write_own",

  // Candidate self-service (non-member)
  APPLICATIONS_READ_OWN: "applications:read_own",
});

/**
 * Static role -> permission matrix (single source of truth).
 */
export const ORG_ROLE_PERMISSIONS = Object.freeze({
  [ORG_ROLES.OWNER]: Object.freeze(
    new Set([
      PERMISSIONS.ORG_READ,
      PERMISSIONS.ORG_UPDATE,
      PERMISSIONS.BILLING_MANAGE,
      PERMISSIONS.MEMBERS_READ,
      PERMISSIONS.MEMBERS_MANAGE,
      PERMISSIONS.ROLES_ASSIGN_OWNER,
      PERMISSIONS.INVITATIONS_MANAGE,
      PERMISSIONS.AUDIT_READ,
      PERMISSIONS.JOBS_READ,
      PERMISSIONS.JOBS_MANAGE,
      PERMISSIONS.CANDIDATES_READ_ALL,
      PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED,
      PERMISSIONS.CANDIDATES_MANAGE,
      PERMISSIONS.CANDIDATES_EXPORT,
      PERMISSIONS.CANDIDATES_DELETE,
      PERMISSIONS.INTERVIEWS_READ_ASSIGNED,
      PERMISSIONS.FEEDBACK_WRITE_OWN,
    ]),
  ),
  [ORG_ROLES.HR_ADMIN]: Object.freeze(
    new Set([
      PERMISSIONS.ORG_READ,
      PERMISSIONS.MEMBERS_READ,
      PERMISSIONS.MEMBERS_MANAGE,
      PERMISSIONS.INVITATIONS_MANAGE,
      PERMISSIONS.AUDIT_READ,
      PERMISSIONS.JOBS_READ,
      PERMISSIONS.JOBS_MANAGE,
      PERMISSIONS.CANDIDATES_READ_ALL,
      PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED,
      PERMISSIONS.CANDIDATES_MANAGE,
      PERMISSIONS.CANDIDATES_EXPORT,
      PERMISSIONS.CANDIDATES_DELETE,
      PERMISSIONS.INTERVIEWS_READ_ASSIGNED,
      PERMISSIONS.FEEDBACK_WRITE_OWN,
    ]),
  ),
  [ORG_ROLES.RECRUITER]: Object.freeze(
    new Set([
      PERMISSIONS.ORG_READ,
      PERMISSIONS.MEMBERS_READ,
      PERMISSIONS.JOBS_READ,
      PERMISSIONS.JOBS_MANAGE,
      PERMISSIONS.CANDIDATES_READ_ALL,
      PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED,
      PERMISSIONS.CANDIDATES_MANAGE,
      PERMISSIONS.INTERVIEWS_READ_ASSIGNED,
      PERMISSIONS.FEEDBACK_WRITE_OWN,
    ]),
  ),
  [ORG_ROLES.HIRING_MANAGER]: Object.freeze(
    new Set([
      PERMISSIONS.ORG_READ,
      PERMISSIONS.JOBS_READ,
      PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED,
      PERMISSIONS.INTERVIEWS_READ_ASSIGNED,
      PERMISSIONS.FEEDBACK_WRITE_OWN,
    ]),
  ),
  [ORG_ROLES.INTERVIEWER]: Object.freeze(
    new Set([
      PERMISSIONS.ORG_READ,
      PERMISSIONS.INTERVIEWS_READ_ASSIGNED,
      PERMISSIONS.FEEDBACK_WRITE_OWN,
    ]),
  ),
});

/**
 * MFA is mandatory for Super Admin, Owner, and HR Admin accounts.
 */
export function requiresMfa({ platformRole, orgRole } = {}) {
  return (
    platformRole === PLATFORM_ROLES.SUPER_ADMIN ||
    orgRole === ORG_ROLES.OWNER ||
    orgRole === ORG_ROLES.HR_ADMIN
  );
}

/**
 * Single permission check used across pages, API routes, and background jobs.
 *
 * Keeps Super Admin strictly separate from company roles and Candidate strictly
 * limited to self-service application access.
 */
export function hasPermission(actor, permission) {
  if (!actor) {
    return false;
  }

  if (permission === PERMISSIONS.PLATFORM_MANAGE) {
    return actor.platformRole === PLATFORM_ROLES.SUPER_ADMIN;
  }

  if (permission === PERMISSIONS.APPLICATIONS_READ_OWN) {
    return actor.platformRole === PLATFORM_ROLES.CANDIDATE;
  }

  // Candidates are never granted company permissions.
  if (actor.platformRole === PLATFORM_ROLES.CANDIDATE) {
    return false;
  }

  // Super Admin stays separate from company tenant roles unless they hold an explicit membership.
  if (!actor.orgRole || !actor.organizationId) {
    return false;
  }

  const perms = ORG_ROLE_PERMISSIONS[actor.orgRole];
  return Boolean(perms?.has(permission));
}

/**
 * Role management hierarchy:
 * - Only OWNER can assign, modify, or remove another OWNER.
 * - HR_ADMIN can manage non-OWNER roles (HR_ADMIN, RECRUITER, HIRING_MANAGER, INTERVIEWER).
 * - Other roles cannot manage team roles.
 */
export function canManageRole(actorOrgRole, targetRole) {
  if (!actorOrgRole || !targetRole) {
    return false;
  }
  if (actorOrgRole === ORG_ROLES.OWNER) {
    return ORG_ROLE_LIST.includes(targetRole);
  }
  if (actorOrgRole === ORG_ROLES.HR_ADMIN) {
    return ORG_ROLE_LIST.includes(targetRole) && targetRole !== ORG_ROLES.OWNER;
  }
  return false;
}

/**
 * Returns true if the actor is allowed to invite a user with the requested role.
 */
export function canInviteRole(actorOrgRole, requestedRole) {
  return canManageRole(actorOrgRole, requestedRole);
}

/**
 * Throws a standardized 403 error if the actor lacks the required permission.
 */
export function assertPermission(actor, permission) {
  if (!hasPermission(actor, permission)) {
    throw new AppError(
      "FORBIDDEN",
      `You do not have permission to perform this action (${permission}).`,
      403,
    );
  }
}

/**
 * Throws a standardized 403 error when MFA is mandatory for the actor's role
 * but not yet enrolled.
 */
export function assertMfaSatisfied(actor) {
  if (requiresMfa(actor) && !actor.twoFactorEnabled) {
    throw new AppError(
      "MFA_REQUIRED",
      "Multi-factor authentication (MFA) must be enabled for your role before accessing this resource.",
      403,
    );
  }
}
