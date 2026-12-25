import { describe, expect, it } from "vitest";
import {
  buildCandidatesCsv,
  deleteCandidateCompletely,
  escapeCsvCell,
  findDuplicateCandidates,
  normalizePhone,
} from "@/lib/candidates";
import { hasPermission, ORG_ROLES, PERMISSIONS, PLATFORM_ROLES } from "@/lib/permissions";
import { createPreviewToken, verifyPreviewToken } from "@/lib/storage";
import { scanFileBuffer, validateResumeUpload } from "@/lib/upload-security";

function makeFakeFile(name, type, content) {
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
  return {
    name,
    type,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
  };
}

describe("Module D: upload security, duplicate detection, CSV export, preview tokens & full deletion", () => {
  it("accepts a valid PDF and rejects disallowed extensions, oversized files, spoofed signatures, and malware", async () => {
    const validPdf = makeFakeFile("resume.pdf", "application/pdf", "%PDF-1.4\n%resume body");
    const ok = await validateResumeUpload(validPdf);
    expect(ok.scanStatus).toBe("CLEAN");
    expect(ok.mimeType).toBe("application/pdf");
    expect(ok.checksumSha256).toHaveLength(64);

    const exe = makeFakeFile("virus.exe", "application/octet-stream", "MZ\x90\x00");
    await expect(validateResumeUpload(exe)).rejects.toMatchObject({
      code: "UNSUPPORTED_FILE_TYPE",
    });

    const spoofedPdf = makeFakeFile("fake.pdf", "application/pdf", "MZ\x90\x00not a pdf");
    await expect(validateResumeUpload(spoofedPdf)).rejects.toMatchObject({
      code: "INVALID_FILE_SIGNATURE",
    });

    const oversized = makeFakeFile(
      "huge.pdf",
      "application/pdf",
      Buffer.concat([Buffer.from("%PDF-1.4"), Buffer.alloc(5 * 1024 * 1024 + 10)]),
    );
    await expect(validateResumeUpload(oversized)).rejects.toMatchObject({
      code: "FILE_TOO_LARGE",
      status: 413,
    });

    const eicar = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";
    expect(scanFileBuffer(Buffer.from(eicar)).status).toBe("QUARANTINED");
    const infectedTxt = makeFakeFile("cv.txt", "text/plain", eicar);
    await expect(validateResumeUpload(infectedTxt)).rejects.toMatchObject({
      code: "MALWARE_DETECTED",
      status: 422,
    });
  });

  it("normalizes phone numbers and detects duplicates within the same organization only", async () => {
    expect(normalizePhone("+91 98765-43210")).toBe("919876543210");
    expect(normalizePhone("123")).toBeNull();

    const rows = [
      {
        id: "c-a1",
        organizationId: "org-a",
        fullName: "Alice",
        email: "alice@example.com",
        phone: "+91 98765-43210",
        phoneNormalized: "919876543210",
      },
      {
        id: "c-b1",
        organizationId: "org-b",
        fullName: "Alice Copy",
        email: "alice@example.com",
        phone: "+91 98765-43210",
        phoneNormalized: "919876543210",
      },
    ];

    const prisma = {
      candidate: {
        findMany: async ({ where }) =>
          rows.filter(
            (r) =>
              r.organizationId === where.organizationId &&
              where.OR.some(
                (cond) =>
                  (cond.email && r.email === cond.email) ||
                  (cond.phoneNormalized && r.phoneNormalized === cond.phoneNormalized),
              ),
          ),
      },
    };

    const dupes = await findDuplicateCandidates(prisma, "org-a", {
      email: "ALICE@example.com",
      phone: "91-98765-43210",
    });
    expect(dupes.map((d) => d.id)).toEqual(["c-a1"]);
  });

  it("signs and verifies short-lived resume preview tokens and rejects tampered or expired tokens", () => {
    const token = createPreviewToken(
      {
        key: "org-a/resumes/abc.pdf",
        organizationId: "org-a",
        mimeType: "application/pdf",
        fileName: "resume.pdf",
        expiresInSeconds: 60,
      },
      "test-secret",
    );

    expect(verifyPreviewToken(token, "test-secret")?.key).toBe("org-a/resumes/abc.pdf");
    expect(verifyPreviewToken(token, "wrong-secret")).toBeNull();
    expect(verifyPreviewToken(`${token}x`, "test-secret")).toBeNull();

    const expired = createPreviewToken(
      {
        key: "org-a/resumes/abc.pdf",
        organizationId: "org-a",
        mimeType: "application/pdf",
        fileName: "resume.pdf",
        expiresInSeconds: -10,
      },
      "test-secret",
    );
    expect(verifyPreviewToken(expired, "test-secret")).toBeNull();
  });

  it("escapes CSV formula injection and restricts export/delete permissions to Owner and HR Admin", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    const csv = buildCandidatesCsv([
      {
        id: "c-1",
        fullName: "=HYPERLINK(\"evil\")",
        email: "a@b.com",
        skills: [{ skill: { name: "Node.js" } }],
        tags: [{ tag: { name: "Senior" } }],
        applications: [{ id: "app-1" }],
      },
    ]);
    expect(csv).toContain("\"'=HYPERLINK(\"\"evil\"\")\"");

    const mkActor = (orgRole) => ({
      userId: "u1",
      organizationId: "org-a",
      orgRole,
      platformRole: PLATFORM_ROLES.USER,
      twoFactorEnabled: true,
    });
    expect(hasPermission(mkActor(ORG_ROLES.OWNER), PERMISSIONS.CANDIDATES_EXPORT)).toBe(true);
    expect(hasPermission(mkActor(ORG_ROLES.HR_ADMIN), PERMISSIONS.CANDIDATES_DELETE)).toBe(true);
    expect(hasPermission(mkActor(ORG_ROLES.RECRUITER), PERMISSIONS.CANDIDATES_EXPORT)).toBe(false);
    expect(hasPermission(mkActor(ORG_ROLES.RECRUITER), PERMISSIONS.CANDIDATES_DELETE)).toBe(false);
  });

  it("deletes files, clears extracted text and embedding refs, cascades DB rows, and writes an anonymized audit log", async () => {
    const deletedFiles = [];
    const auditLogs = [];
    let profileData = { extractedText: "secret resume text", embeddingRef: "vec-123" };
    let resumeData = { id: "r1", storageKey: "org-a/resumes/1.pdf", storageProvider: "local", extractedText: "secret" };
    let candidates = [{ id: "c1", organizationId: "org-a" }];

    const tx = {
      candidateProfile: {
        updateMany: async ({ data }) => {
          profileData = { ...profileData, ...data };
          return { count: 1 };
        },
      },
      resume: {
        updateMany: async ({ data }) => {
          resumeData = { ...resumeData, ...data };
          return { count: 1 };
        },
      },
      candidate: {
        delete: async ({ where }) => {
          candidates = candidates.filter((c) => c.id !== where.id);
        },
      },
      auditLog: {
        create: async ({ data }) => {
          auditLogs.push(data);
          return data;
        },
      },
    };

    const prisma = {
      candidate: {
        findFirst: async ({ where }) =>
          where.organizationId === "org-a" && where.id === "c1"
            ? {
                id: "c1",
                resumes: [resumeData],
                documents: [{ id: "d1", storageKey: "org-a/docs/2.pdf", storageProvider: "local" }],
              }
            : null,
      },
      $transaction: async (fn) => fn(tx),
    };

    // Company B cannot delete Company A's candidate (404)
    await expect(
      deleteCandidateCompletely(prisma, {
        organizationId: "org-b",
        candidateId: "c1",
        actorUserId: "bob",
        deleteFileFn: async (f) => deletedFiles.push(f),
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(deletedFiles).toHaveLength(0);

    // Company A deletes candidate completely
    const res = await deleteCandidateCompletely(prisma, {
      organizationId: "org-a",
      candidateId: "c1",
      actorUserId: "alice",
      deleteFileFn: async (f) => deletedFiles.push(f),
    });

    expect(res).toEqual({ deleted: true, id: "c1", deletedFilesCount: 2 });
    expect(deletedFiles).toEqual([
      { key: "org-a/resumes/1.pdf", provider: "local" },
      { key: "org-a/docs/2.pdf", provider: "local" },
    ]);
    expect(profileData).toEqual({ extractedText: null, embeddingRef: null });
    expect(resumeData.extractedText).toBeNull();
    expect(candidates).toHaveLength(0);
    expect(auditLogs[0].action).toBe("candidate.deleted");
    expect(auditLogs[0].metadata).toEqual({ deletedFilesCount: 2, reason: "privacy_deletion" });
  });
});
