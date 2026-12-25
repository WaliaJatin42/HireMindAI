import { beforeEach, describe, expect, it } from "vitest";
import {
  acceptInvitationTransaction,
  createInvitationToken,
  hashInvitationToken,
} from "@/lib/invitations";
import { ORG_ROLES } from "@/lib/permissions";
import { createTenantDb, forOrganizationJob } from "@/lib/tenant-db";

/**
 * In-memory Prisma double that faithfully applies `where`, `organizationId`,
 * `updateMany`, `deleteMany`, and `$transaction` semantics so we prove
 * tenant isolation between Company A and Company B without needing a live DB.
 */
function createInMemoryPrisma() {
  const state = {
    organizations: [],
    users: [],
    memberships: [],
    invitations: [],
    auditLogs: [],
    sessions: [],
  };

  const matches = (row, where = {}) =>
    Object.entries(where).every(([key, value]) => {
      if (value === undefined) return true;
      if (value === null) return row[key] === null;
      if (typeof value === "object" && value !== null && "gt" in value) {
        return row[key] > value.gt;
      }
      if (key === "organizationId_userId") {
        return row.organizationId === value.organizationId && row.userId === value.userId;
      }
      return row[key] === value;
    });

  const makeTx = () => ({
    organization: {
      findUnique: async ({ where }) => state.organizations.find((o) => matches(o, where)) ?? null,
      update: async ({ where, data }) => {
        const org = state.organizations.find((o) => matches(o, where));
        if (!org) throw new Error("Not found");
        Object.assign(org, data, { updatedAt: new Date() });
        return { ...org };
      },
    },
    membership: {
      findMany: async ({ where } = {}) =>
        state.memberships.filter((m) => matches(m, where)).map((m) => ({ ...m })),
      findFirst: async ({ where } = {}) =>
        state.memberships.find((m) => matches(m, where)) ?? null,
      findUnique: async ({ where }) =>
        state.memberships.find((m) => matches(m, where)) ?? null,
      count: async ({ where } = {}) => state.memberships.filter((m) => matches(m, where)).length,
      create: async ({ data }) => {
        const row = {
          id: `mem-${state.memberships.length + 1}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        };
        state.memberships.push(row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const row of state.memberships) {
          if (matches(row, where)) {
            Object.assign(row, data, { updatedAt: new Date() });
            count += 1;
          }
        }
        return { count };
      },
      deleteMany: async ({ where }) => {
        const before = state.memberships.length;
        state.memberships = state.memberships.filter((row) => !matches(row, where));
        return { count: before - state.memberships.length };
      },
    },
    invitation: {
      findMany: async ({ where } = {}) =>
        state.invitations.filter((i) => matches(i, where)).map((i) => ({ ...i })),
      findFirst: async ({ where } = {}) =>
        state.invitations.find((i) => matches(i, where)) ?? null,
      findUnique: async ({ where }) => {
        const inv = state.invitations.find((i) => matches(i, where));
        if (!inv) return null;
        const organization = state.organizations.find((o) => o.id === inv.organizationId);
        return { ...inv, organization };
      },
      create: async ({ data }) => {
        const row = {
          id: `inv-${state.invitations.length + 1}`,
          acceptedAt: null,
          acceptedById: null,
          revokedAt: null,
          createdAt: new Date(),
          ...data,
        };
        state.invitations.push(row);
        return { ...row };
      },
      updateMany: async ({ where, data }) => {
        let count = 0;
        for (const row of state.invitations) {
          if (matches(row, where)) {
            Object.assign(row, data);
            count += 1;
          }
        }
        return { count };
      },
    },
    auditLog: {
      findMany: async ({ where } = {}) =>
        state.auditLogs.filter((a) => matches(a, where)).map((a) => ({ ...a })),
      create: async ({ data }) => {
        const row = { id: `aud-${state.auditLogs.length + 1}`, createdAt: new Date(), ...data };
        state.auditLogs.push(row);
        return { ...row };
      },
    },
    session: {
      update: async ({ where, data }) => {
        const s = state.sessions.find((row) => matches(row, where));
        if (!s) throw new Error("Session not found");
        Object.assign(s, data);
        return { ...s };
      },
    },
  });

  const client = makeTx();
  client.$transaction = async (fn) => fn(makeTx());
  client._state = state;
  return client;
}

describe("tenant isolation (Company A vs Company B)", () => {
  let prisma;
  let companyADb;
  let companyBDb;

  beforeEach(() => {
    prisma = createInMemoryPrisma();
    prisma._state.organizations.push(
      { id: "org-a", name: "Company A", slug: "company-a", domain: "a.com", settings: {} },
      { id: "org-b", name: "Company B", slug: "company-b", domain: "b.com", settings: {} },
    );
    prisma._state.memberships.push(
      { id: "mem-a1", organizationId: "org-a", userId: "alice", role: ORG_ROLES.OWNER },
      { id: "mem-b1", organizationId: "org-b", userId: "bob", role: ORG_ROLES.OWNER },
      { id: "mem-b2", organizationId: "org-b", userId: "carol", role: ORG_ROLES.RECRUITER },
    );
    prisma._state.invitations.push({
      id: "inv-b1",
      organizationId: "org-b",
      email: "dave@b.com",
      role: ORG_ROLES.INTERVIEWER,
      tokenHash: hashInvitationToken("secret-b-token"),
      invitedById: "bob",
      expiresAt: new Date(Date.now() + 60_000),
      acceptedAt: null,
      revokedAt: null,
    });
    prisma._state.auditLogs.push(
      { id: "aud-a1", organizationId: "org-a", actorUserId: "alice", action: "org.a.event" },
      { id: "aud-b1", organizationId: "org-b", actorUserId: "bob", action: "org.b.secret" },
    );
    prisma._state.sessions.push({
      id: "sess-eve",
      userId: "eve",
      activeOrganizationId: null,
    });

    companyADb = createTenantDb({ userId: "alice", organizationId: "org-a" }, prisma);
    companyBDb = createTenantDb({ userId: "bob", organizationId: "org-b" }, prisma);
  });

  it("prevents Company A from reading Company B's organization, members, invitations, or audit logs", async () => {
    expect((await companyADb.organization.get()).id).toBe("org-a");
    expect((await companyADb.memberships.list()).map((m) => m.id)).toEqual(["mem-a1"]);
    expect(await companyADb.memberships.findById("mem-b1")).toBeNull();
    expect(await companyADb.memberships.findByUserId("bob")).toBeNull();
    expect(await companyADb.invitations.list()).toEqual([]);
    expect(await companyADb.invitations.findById("inv-b1")).toBeNull();
    expect((await companyADb.auditLogs.list()).map((a) => a.action)).toEqual(["org.a.event"]);
  });

  it("returns 404 NOT_FOUND when Company A tries to change, remove, or revoke Company B's records", async () => {
    await expect(companyADb.memberships.updateRole("mem-b2", ORG_ROLES.OWNER)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(companyADb.memberships.remove("mem-b2")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    await expect(companyADb.invitations.revoke("inv-b1")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    // Confirm Company B's records are completely untouched.
    expect((await companyBDb.memberships.findById("mem-b2")).role).toBe(ORG_ROLES.RECRUITER);
    expect((await companyBDb.invitations.findById("inv-b1")).revokedAt).toBeNull();
  });

  it("forces ctx.organizationId even when caller attempts to inject another organizationId on create", async () => {
    const created = await companyADb.invitations.create({
      organizationId: "org-b", // attempted cross-tenant spoof
      email: "new@a.com",
      role: ORG_ROLES.RECRUITER,
      tokenHash: hashInvitationToken("tok-a"),
      invitedById: "alice",
      expiresAt: new Date(Date.now() + 60_000),
    });

    expect(created.organizationId).toBe("org-a");
    expect(await companyBDb.invitations.findById(created.id)).toBeNull();
  });

  it("requires a verified organizationId for both API contexts and background jobs", async () => {
    expect(() => createTenantDb({ userId: "alice" }, prisma)).toThrow(/organization membership/i);
    await expect(forOrganizationJob("org-does-not-exist", prisma)).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });

    const jobDb = await forOrganizationJob("org-b", prisma);
    expect((await jobDb.memberships.list()).map((m) => m.id)).toEqual(["mem-b1", "mem-b2"]);
  });

  it("hashes invitation tokens and enforces single-use, expiry, revocation, and verified email match", async () => {
    const { token, tokenHash, expiresAt } = createInvitationToken();
    expect(tokenHash).not.toBe(token);
    expect(hashInvitationToken(token)).toBe(tokenHash);

    await prisma.invitation.create({
      data: {
        organizationId: "org-a",
        email: "eve@a.com",
        role: ORG_ROLES.RECRUITER,
        tokenHash,
        invitedById: "alice",
        expiresAt,
      },
    });

    // Unverified email rejected.
    await expect(
      acceptInvitationTransaction({
        prismaClient: prisma,
        token,
        user: { id: "eve", email: "eve@a.com", emailVerified: false },
        sessionId: "sess-eve",
      }),
    ).rejects.toMatchObject({ code: "EMAIL_NOT_VERIFIED", status: 403 });

    // Wrong email rejected.
    await expect(
      acceptInvitationTransaction({
        prismaClient: prisma,
        token,
        user: { id: "mallory", email: "mallory@evil.com", emailVerified: true },
        sessionId: "sess-eve",
      }),
    ).rejects.toMatchObject({ code: "INVITATION_EMAIL_MISMATCH", status: 403 });

    // First valid redemption succeeds and sets activeOrganizationId.
    const accepted = await acceptInvitationTransaction({
      prismaClient: prisma,
      token,
      user: { id: "eve", email: "eve@a.com", emailVerified: true },
      sessionId: "sess-eve",
    });
    expect(accepted.organization.id).toBe("org-a");
    expect(accepted.membership.role).toBe(ORG_ROLES.RECRUITER);
    expect(prisma._state.sessions.find((s) => s.id === "sess-eve").activeOrganizationId).toBe(
      "org-a",
    );

    // Second redemption of the same token fails (single-use).
    await expect(
      acceptInvitationTransaction({
        prismaClient: prisma,
        token,
        user: { id: "eve", email: "eve@a.com", emailVerified: true },
        sessionId: "sess-eve",
      }),
    ).rejects.toMatchObject({ code: "INVITATION_USED", status: 409 });

    // Expired invitation rejected.
    const expired = createInvitationToken();
    await prisma.invitation.create({
      data: {
        organizationId: "org-a",
        email: "late@a.com",
        role: ORG_ROLES.INTERVIEWER,
        tokenHash: expired.tokenHash,
        invitedById: "alice",
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await expect(
      acceptInvitationTransaction({
        prismaClient: prisma,
        token: expired.token,
        user: { id: "late", email: "late@a.com", emailVerified: true },
        sessionId: "sess-eve",
      }),
    ).rejects.toMatchObject({ code: "INVITATION_EXPIRED", status: 410 });
  });
});
