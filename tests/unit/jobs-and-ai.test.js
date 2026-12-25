import { describe, expect, it } from "vitest";
import { aiGeneratedJobSchema } from "@/features/jobs/schemas/job-schemas";
import { estimateOpenAICostUsd } from "@/lib/ai/cost";
import { runStructuredAiPrompt } from "@/lib/ai/service";
import { assertAiReviewBeforePublish, JOB_STATUSES } from "@/lib/jobs";
import { deduplicateSkills, normalizeSkillName } from "@/lib/skills";
import { createTenantDb } from "@/lib/tenant-db";

function createAiTestPrisma() {
  const promptVersions = [];
  const usageLogs = [];
  return {
    _state: { promptVersions, usageLogs },
    aiPromptVersion: {
      findFirst: async ({ where }) =>
        promptVersions.find((p) => p.key === where.key && p.isActive) ?? null,
      upsert: async ({ create }) => {
        const record = { id: `pv-${promptVersions.length + 1}`, ...create };
        promptVersions.push(record);
        return record;
      },
    },
    aiUsageLog: {
      count: async ({ where }) =>
        usageLogs.filter((log) => {
          if (where.organizationId && log.organizationId !== where.organizationId) return false;
          if (where.userId && log.userId !== where.userId) return false;
          if (where.createdAt?.gte && log.createdAt < where.createdAt.gte) return false;
          if (where.status?.in && !where.status.in.includes(log.status)) return false;
          return true;
        }).length,
      create: async ({ data }) => {
        const record = { id: `log-${usageLogs.length + 1}`, createdAt: new Date(), ...data };
        usageLogs.push(record);
        return record;
      },
    },
  };
}

describe("Module C: skills, AI review gate, shared AI service, and job tenant isolation", () => {
  it("normalizes and deduplicates skills consistently", () => {
    expect(normalizeSkillName("  Node.js  ")).toEqual({ name: "Node.js", slug: "node-js" });
    expect(deduplicateSkills(["Node.js", "node js", "NODE.JS", "PostgreSQL", "  "])).toEqual([
      { name: "Node.js", slug: "node-js" },
      { name: "PostgreSQL", slug: "postgresql" },
    ]);
  });

  it("blocks publishing an unreviewed AI-generated job draft", () => {
    expect(() =>
      assertAiReviewBeforePublish({
        targetStatus: JOB_STATUSES.PUBLISHED,
        aiGenerated: true,
        aiReviewedAt: null,
        confirmAiReview: false,
      }),
    ).toThrow(/reviewed and confirmed/i);

    // Allowed as draft without review
    expect(() =>
      assertAiReviewBeforePublish({
        targetStatus: JOB_STATUSES.DRAFT,
        aiGenerated: true,
        aiReviewedAt: null,
        confirmAiReview: false,
      }),
    ).not.toThrow();

    // Allowed once explicitly confirmed
    expect(() =>
      assertAiReviewBeforePublish({
        targetStatus: JOB_STATUSES.PUBLISHED,
        aiGenerated: true,
        aiReviewedAt: null,
        confirmAiReview: true,
      }),
    ).not.toThrow();

    // Allowed once already reviewed earlier
    expect(() =>
      assertAiReviewBeforePublish({
        targetStatus: JOB_STATUSES.PUBLISHED,
        aiGenerated: true,
        aiReviewedAt: new Date(),
        confirmAiReview: false,
      }),
    ).not.toThrow();
  });

  it("validates AI output with Zod, logs tokens/cost, and enforces prompt versioning", async () => {
    const prisma = createAiTestPrisma();
    const fakeOpenAI = {
      chat: {
        completions: {
          create: async () => ({
            usage: { prompt_tokens: 120, completion_tokens: 280, total_tokens: 400 },
            choices: [
              {
                message: {
                  content: JSON.stringify({
                    title: "Senior Backend Engineer",
                    employmentType: "FULL_TIME",
                    experienceMinYears: 4,
                    experienceMaxYears: 7,
                    education: "B.S. in Computer Science or equivalent",
                    description:
                      "Build scalable backend APIs and services powering our core recruiting workflows across teams.",
                    responsibilities: ["Design REST APIs", "Mentor engineers"],
                    requiredSkills: ["Node.js", "PostgreSQL"],
                    preferredSkills: ["Redis"],
                    interviewTopics: ["System design", "SQL indexing"],
                  }),
                },
              },
            ],
          }),
        },
      },
    };

    const result = await runStructuredAiPrompt({
      prismaClient: prisma,
      organizationId: "org-a",
      userId: "user-1",
      promptKey: "job-generator",
      variables: { prompt: "Senior Node.js engineer", contextBlock: "" },
      outputSchema: aiGeneratedJobSchema,
      openaiClient: fakeOpenAI,
    });

    expect(result.data.title).toBe("Senior Backend Engineer");
    expect(result.meta.promptVersion).toBe(1);
    expect(result.meta.usage.totalTokens).toBe(400);
    expect(result.meta.usage.estimatedCostUsd).toBe(estimateOpenAICostUsd("gpt-4o-mini", 120, 280));
    expect(prisma._state.usageLogs).toHaveLength(1);
    expect(prisma._state.usageLogs[0].status).toBe("success");
    expect(prisma._state.promptVersions).toHaveLength(1);
  });

  it("rejects and logs invalid AI output and enforces rate limits", async () => {
    const prisma = createAiTestPrisma();
    const badOpenAI = {
      chat: {
        completions: {
          create: async () => ({
            usage: { prompt_tokens: 50, completion_tokens: 20, total_tokens: 70 },
            choices: [{ message: { content: JSON.stringify({ title: "x" }) } }],
          }),
        },
      },
    };

    await expect(
      runStructuredAiPrompt({
        prismaClient: prisma,
        organizationId: "org-a",
        userId: "user-1",
        promptKey: "job-generator",
        variables: { prompt: "Short role", contextBlock: "" },
        outputSchema: aiGeneratedJobSchema,
        openaiClient: badOpenAI,
      }),
    ).rejects.toMatchObject({ code: "AI_INVALID_OUTPUT", status: 502 });

    expect(prisma._state.usageLogs[0].status).toBe("validation_failed");

    // Second request hits user hourly limit of 1
    await expect(
      runStructuredAiPrompt({
        prismaClient: prisma,
        organizationId: "org-a",
        userId: "user-1",
        promptKey: "job-generator",
        variables: { prompt: "Another role", contextBlock: "" },
        outputSchema: aiGeneratedJobSchema,
        openaiClient: badOpenAI,
        rateLimits: { userHourlyLimit: 1, orgDailyLimit: 10 },
      }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED", status: 429 });

    expect(prisma._state.usageLogs[1].status).toBe("rate_limited");
  });

  it("prevents Company A from reading or deleting Company B's jobs or departments", async () => {
    const jobs = [
      { id: "job-a1", organizationId: "org-a", title: "A Engineer" },
      { id: "job-b1", organizationId: "org-b", title: "B Secret Role" },
    ];
    const departments = [
      { id: "dept-a1", organizationId: "org-a", name: "Engineering" },
      { id: "dept-b1", organizationId: "org-b", name: "Secret Lab" },
    ];

    const fakePrisma = {
      job: {
        findMany: async ({ where }) => jobs.filter((j) => j.organizationId === where.organizationId),
        findFirst: async ({ where }) =>
          jobs.find((j) => j.organizationId === where.organizationId && j.id === where.id) ?? null,
        deleteMany: async ({ where }) => {
          const idx = jobs.findIndex(
            (j) => j.organizationId === where.organizationId && j.id === where.id,
          );
          if (idx === -1) return { count: 0 };
          jobs.splice(idx, 1);
          return { count: 1 };
        },
      },
      department: {
        findMany: async ({ where }) =>
          departments.filter((d) => d.organizationId === where.organizationId),
        findFirst: async ({ where }) =>
          departments.find(
            (d) => d.organizationId === where.organizationId && d.id === where.id,
          ) ?? null,
      },
    };

    const companyADb = createTenantDb({ userId: "alice", organizationId: "org-a" }, fakePrisma);
    expect((await companyADb.jobs.list()).map((j) => j.id)).toEqual(["job-a1"]);
    expect(await companyADb.jobs.findById("job-b1")).toBeNull();
    await expect(companyADb.jobs.remove("job-b1")).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    expect(await companyADb.departments.findById("dept-b1")).toBeNull();
    expect(jobs.find((j) => j.id === "job-b1")).toBeDefined();
  });
});
