import { describe, expect, it } from "vitest";
import {
  assertMfaSatisfied,
  assertPermission,
  canInviteRole,
  canManageRole,
  hasPermission,
  ORG_ROLES,
  PERMISSIONS,
  PLATFORM_ROLES,
  requiresMfa,
} from "@/lib/permissions";

describe("roles and permissions matrix", () => {
  const companyActor = (orgRole, extras = {}) => ({
    userId: "user-1",
    organizationId: "org-a",
    orgRole,
    platformRole: PLATFORM_ROLES.USER,
    twoFactorEnabled: true,
    ...extras,
  });

  it("keeps Super Admin separate from company roles", () => {
    const superAdmin = {
      userId: "sa-1",
      organizationId: null,
      orgRole: null,
      platformRole: PLATFORM_ROLES.SUPER_ADMIN,
      twoFactorEnabled: true,
    };

    expect(hasPermission(superAdmin, PERMISSIONS.PLATFORM_MANAGE)).toBe(true);
    expect(hasPermission(superAdmin, PERMISSIONS.ORG_UPDATE)).toBe(false);
    expect(hasPermission(superAdmin, PERMISSIONS.JOBS_MANAGE)).toBe(false);
    expect(hasPermission(superAdmin, PERMISSIONS.CANDIDATES_READ_ALL)).toBe(false);

    // Company Owner cannot access platform management.
    expect(hasPermission(companyActor(ORG_ROLES.OWNER), PERMISSIONS.PLATFORM_MANAGE)).toBe(false);
  });

  it("keeps Candidate strictly outside company membership access", () => {
    const candidate = {
      userId: "cand-1",
      organizationId: "org-a", // even if passed accidentally
      orgRole: ORG_ROLES.OWNER,
      platformRole: PLATFORM_ROLES.CANDIDATE,
      twoFactorEnabled: false,
    };

    expect(hasPermission(candidate, PERMISSIONS.APPLICATIONS_READ_OWN)).toBe(true);
    expect(hasPermission(candidate, PERMISSIONS.ORG_READ)).toBe(false);
    expect(hasPermission(candidate, PERMISSIONS.JOBS_READ)).toBe(false);
    expect(hasPermission(candidate, PERMISSIONS.CANDIDATES_READ_ALL)).toBe(false);
    expect(hasPermission(candidate, PERMISSIONS.MEMBERS_READ)).toBe(false);
  });

  it("enforces exact access for every company role", () => {
    const owner = companyActor(ORG_ROLES.OWNER);
    expect(hasPermission(owner, PERMISSIONS.ORG_UPDATE)).toBe(true);
    expect(hasPermission(owner, PERMISSIONS.BILLING_MANAGE)).toBe(true);
    expect(hasPermission(owner, PERMISSIONS.ROLES_ASSIGN_OWNER)).toBe(true);
    expect(hasPermission(owner, PERMISSIONS.AUDIT_READ)).toBe(true);

    const hrAdmin = companyActor(ORG_ROLES.HR_ADMIN);
    expect(hasPermission(hrAdmin, PERMISSIONS.MEMBERS_MANAGE)).toBe(true);
    expect(hasPermission(hrAdmin, PERMISSIONS.INVITATIONS_MANAGE)).toBe(true);
    expect(hasPermission(hrAdmin, PERMISSIONS.JOBS_MANAGE)).toBe(true);
    expect(hasPermission(hrAdmin, PERMISSIONS.BILLING_MANAGE)).toBe(false);
    expect(hasPermission(hrAdmin, PERMISSIONS.ORG_UPDATE)).toBe(false);
    expect(hasPermission(hrAdmin, PERMISSIONS.ROLES_ASSIGN_OWNER)).toBe(false);

    const recruiter = companyActor(ORG_ROLES.RECRUITER);
    expect(hasPermission(recruiter, PERMISSIONS.JOBS_MANAGE)).toBe(true);
    expect(hasPermission(recruiter, PERMISSIONS.CANDIDATES_READ_ALL)).toBe(true);
    expect(hasPermission(recruiter, PERMISSIONS.INVITATIONS_MANAGE)).toBe(false);
    expect(hasPermission(recruiter, PERMISSIONS.AUDIT_READ)).toBe(false);

    const hiringManager = companyActor(ORG_ROLES.HIRING_MANAGER);
    expect(
      hasPermission(hiringManager, PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED),
    ).toBe(true);
    expect(hasPermission(hiringManager, PERMISSIONS.FEEDBACK_WRITE_OWN)).toBe(true);
    expect(hasPermission(hiringManager, PERMISSIONS.CANDIDATES_READ_ALL)).toBe(false);
    expect(hasPermission(hiringManager, PERMISSIONS.JOBS_MANAGE)).toBe(false);

    const interviewer = companyActor(ORG_ROLES.INTERVIEWER);
    expect(hasPermission(interviewer, PERMISSIONS.INTERVIEWS_READ_ASSIGNED)).toBe(true);
    expect(hasPermission(interviewer, PERMISSIONS.FEEDBACK_WRITE_OWN)).toBe(true);
    expect(hasPermission(interviewer, PERMISSIONS.CANDIDATES_READ_ALL)).toBe(false);
    expect(hasPermission(interviewer, PERMISSIONS.CANDIDATES_READ_SHORTLISTED_ASSIGNED)).toBe(
      false,
    );
  });

  it("prevents role escalation by HR Admin and lower roles", () => {
    expect(canManageRole(ORG_ROLES.OWNER, ORG_ROLES.OWNER)).toBe(true);
    expect(canManageRole(ORG_ROLES.HR_ADMIN, ORG_ROLES.OWNER)).toBe(false);
    expect(canManageRole(ORG_ROLES.HR_ADMIN, ORG_ROLES.RECRUITER)).toBe(true);
    expect(canInviteRole(ORG_ROLES.HR_ADMIN, ORG_ROLES.HR_ADMIN)).toBe(true);
    expect(canInviteRole(ORG_ROLES.HR_ADMIN, ORG_ROLES.OWNER)).toBe(false);
    expect(canManageRole(ORG_ROLES.RECRUITER, ORG_ROLES.INTERVIEWER)).toBe(false);
  });

  it("requires MFA only for Super Admin, Owner, and HR Admin", () => {
    expect(requiresMfa({ platformRole: PLATFORM_ROLES.SUPER_ADMIN })).toBe(true);
    expect(requiresMfa({ orgRole: ORG_ROLES.OWNER })).toBe(true);
    expect(requiresMfa({ orgRole: ORG_ROLES.HR_ADMIN })).toBe(true);
    expect(requiresMfa({ orgRole: ORG_ROLES.RECRUITER })).toBe(false);
    expect(requiresMfa({ orgRole: ORG_ROLES.HIRING_MANAGER })).toBe(false);
    expect(requiresMfa({ orgRole: ORG_ROLES.INTERVIEWER })).toBe(false);
    expect(requiresMfa({ platformRole: PLATFORM_ROLES.CANDIDATE })).toBe(false);

    expect(() =>
      assertMfaSatisfied(companyActor(ORG_ROLES.OWNER, { twoFactorEnabled: false })),
    ).toThrow(/MFA/i);
    expect(() =>
      assertMfaSatisfied(companyActor(ORG_ROLES.HR_ADMIN, { twoFactorEnabled: false })),
    ).toThrow(/MFA/i);
    expect(() =>
      assertMfaSatisfied(companyActor(ORG_ROLES.RECRUITER, { twoFactorEnabled: false })),
    ).not.toThrow();
  });

  it("throws 403 AppError from assertPermission when unauthorized", () => {
    expect(() =>
      assertPermission(companyActor(ORG_ROLES.INTERVIEWER), PERMISSIONS.MEMBERS_MANAGE),
    ).toThrow(/permission/i);
  });
});
