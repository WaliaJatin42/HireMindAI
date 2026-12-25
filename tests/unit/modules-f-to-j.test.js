import { describe, expect, it, vi } from "vitest";
import {
  buildCalendarEventId,
  buildInterviewNotificationDedupeKey,
  formatInTimezone,
  parseScheduleWindow,
} from "../../src/lib/interviews.js";
import { submitInterviewFeedbackSchema } from "../../src/features/interviews/schemas/interview-schemas.js";
import { ASSISTANT_TOOLS } from "../../src/lib/ai/assistant-tools.js";
import { buildHiringReportData, buildReportCsv } from "../../src/lib/reports.js";
import {
  assertActiveJobLimit,
  DEFAULT_PLANS,
  recordWebhookEventOnce,
} from "../../src/lib/billing.js";
import { ORG_ROLES, PLATFORM_ROLES } from "../../src/lib/permissions.js";

describe("Modules F & H: Interviews & Scorecards", () => {
  it("produces deterministic notification dedupe keys and calendar IDs", () => {
    const start = "2026-12-26T10:00:00.000Z";
    const key1 = buildInterviewNotificationDedupeKey({
      interviewId: "iv_1",
      eventType: "scheduled",
      recipientEmail: "Jane@Example.com",
      scheduledStartIso: start,
    });
    const key2 = buildInterviewNotificationDedupeKey({
      interviewId: "iv_1",
      eventType: "scheduled",
      recipientEmail: "jane@example.com",
      scheduledStartIso: start,
    });
    expect(key1).toBe(key2);

    const keyRescheduled = buildInterviewNotificationDedupeKey({
      interviewId: "iv_1",
      eventType: "rescheduled",
      recipientEmail: "jane@example.com",
      scheduledStartIso: "2026-12-27T10:00:00.000Z",
    });
    expect(keyRescheduled).not.toBe(key1);

    const cal1 = buildCalendarEventId({
      organizationId: "org_a",
      applicationId: "app_1",
      idempotencyKey: "booking-123",
    });
    const cal2 = buildCalendarEventId({
      organizationId: "org_a",
      applicationId: "app_1",
      idempotencyKey: "booking-123",
    });
    expect(cal1).toBe(cal2);
  });

  it("handles timezone conversion and rejects invalid time windows", () => {
    const formatted = formatInTimezone("2026-12-26T10:00:00.000Z", "Asia/Kolkata");
    expect(formatted).toContain("3:30");

    expect(() =>
      parseScheduleWindow("2026-12-26T11:00:00.000Z", "2026-12-26T10:00:00.000Z", "UTC"),
    ).toThrow(/after start time/i);
  });

  it("validates structured interview feedback payloads", () => {
    const valid = submitInterviewFeedbackSchema.safeParse({
      notes: "Strong understanding of React rendering and profiling.",
      recommendation: "YES",
      ratings: [{ criterionKey: "react", label: "React", score: 4, maxScore: 5 }],
    });
    expect(valid.success).toBe(true);

    const invalid = submitInterviewFeedbackSchema.safeParse({
      notes: "ok",
      ratings: [{ criterionKey: "react", label: "React", score: 99, maxScore: 5 }],
    });
    expect(invalid.success).toBe(false);
  });
});

describe("Module G: AI Recruitment Assistant Tools", () => {
  it("enforces tenant isolation and permissions inside tools", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const mockPrisma = { candidate: { findMany } };

    const interviewerActor = {
      platformRole: PLATFORM_ROLES.USER,
      orgRole: ORG_ROLES.INTERVIEWER,
      organizationId: "org_a",
    };

    await expect(
      ASSISTANT_TOOLS.searchCandidates.execute({
        actor: interviewerActor,
        prismaClient: mockPrisma,
        input: { query: "React" },
      }),
    ).rejects.toMatchObject({ status: 403 });

    const recruiterActor = {
      platformRole: PLATFORM_ROLES.USER,
      orgRole: ORG_ROLES.RECRUITER,
      organizationId: "org_a",
    };

    await ASSISTANT_TOOLS.searchCandidates.execute({
      actor: recruiterActor,
      prismaClient: mockPrisma,
      input: { query: "React" },
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ organizationId: "org_a" }),
      }),
    );
  });

  it("always returns outreach emails as unsent drafts requiring human review", async () => {
    const actor = {
      platformRole: PLATFORM_ROLES.USER,
      orgRole: ORG_ROLES.RECRUITER,
      organizationId: "org_a",
      organization: { name: "Acme" },
      user: { name: "Alex" },
    };

    const result = await ASSISTANT_TOOLS.draftOutreachEmail.execute({
      actor,
      input: { candidateName: "Priya", jobTitle: "Frontend Engineer" },
    });
    expect(result.draft).toBe(true);
    expect(result.sent).toBe(false);
    expect(result.requiresHumanReview).toBe(true);
    expect(result.body).toContain("Priya");
  });
});

describe("Module I: Reports & Analytics", () => {
  it("calculates time-to-hire, time-to-fill, conversion, and formula-safe CSV", () => {
    const report = buildHiringReportData({
      jobs: [
        {
          id: "job_1",
          title: "=SUM(A1:A2) Engineer",
          status: "PUBLISHED",
          openings: 2,
          publishedAt: "2026-12-01T00:00:00.000Z",
          createdAt: "2026-12-01T00:00:00.000Z",
          createdBy: { id: "u1", name: "Maya", email: "maya@acme.com" },
        },
      ],
      applications: [
        {
          id: "app_1",
          jobId: "job_1",
          stage: "HIRED",
          appliedAt: "2026-12-05T00:00:00.000Z",
          source: { name: "Career Page" },
        },
        {
          id: "app_2",
          jobId: "job_1",
          stage: "INTERVIEW",
          appliedAt: "2026-12-06T00:00:00.000Z",
          source: { name: "Referral" },
        },
      ],
      stageHistory: [
        { applicationId: "app_1", toStage: "INTERVIEW", changedAt: "2026-12-08T00:00:00.000Z" },
        {
          applicationId: "app_1",
          toStage: "HIRED",
          changedAt: "2026-12-15T00:00:00.000Z",
          changedBy: { id: "u1", name: "Maya", email: "maya@acme.com" },
        },
        { applicationId: "app_2", toStage: "INTERVIEW", changedAt: "2026-12-09T00:00:00.000Z" },
      ],
      interviews: [{ id: "iv_1", status: "COMPLETED", scheduledStart: "2026-12-08T00:00:00.000Z" }],
    });

    expect(report.totals.totalApplications).toBe(2);
    expect(report.totals.totalHired).toBe(1);
    expect(report.totals.avgTimeToHireDays).toBe(10);
    expect(report.totals.avgTimeToFillDays).toBe(14);
    expect(report.totals.interviewConversionRate).toBe(50);

    const csv = buildReportCsv(report);
    expect(csv).toContain("'=SUM(A1:A2) Engineer");
  });
});

describe("Module J: Subscription Limits & Webhook Idempotency", () => {
  it("defines roadmap active job limits accurately", () => {
    const map = Object.fromEntries(DEFAULT_PLANS.map((p) => [p.code, p.maxActiveJobs]));
    expect(map).toEqual({
      FREE: 2,
      STARTER: 10,
      GROWTH: 30,
      ENTERPRISE: null,
    });
  });

  it("blocks publishing a 3rd active job on Free plan without deleting data", async () => {
    const mockPrisma = {
      subscription: {
        findUnique: vi.fn().mockResolvedValue({
          id: "sub_1",
          plan: { code: "FREE", name: "Free", maxActiveJobs: 2 },
        }),
      },
      job: {
        count: vi.fn().mockResolvedValue(2),
      },
    };

    await expect(assertActiveJobLimit(mockPrisma, "org_free")).rejects.toMatchObject({
      code: "PLAN_LIMIT_EXCEEDED",
      status: 403,
    });
  });

  it("processes webhook event IDs at most once", async () => {
    const store = new Map();
    const mockPrisma = {
      webhookEvent: {
        findUnique: vi.fn(async ({ where }) => store.get(where.eventId) || null),
        create: vi.fn(async ({ data }) => {
          store.set(data.eventId, data);
          return data;
        }),
      },
    };

    const first = await recordWebhookEventOnce(mockPrisma, {
      provider: "stripe",
      eventId: "evt_001",
      eventType: "checkout.session.completed",
      organizationId: "org_a",
      payload: {},
    });
    const second = await recordWebhookEventOnce(mockPrisma, {
      provider: "stripe",
      eventId: "evt_001",
      eventType: "checkout.session.completed",
      organizationId: "org_a",
      payload: {},
    });

    expect(first.duplicate).toBe(false);
    expect(second.duplicate).toBe(true);
    expect(mockPrisma.webhookEvent.create).toHaveBeenCalledTimes(1);
  });
});
