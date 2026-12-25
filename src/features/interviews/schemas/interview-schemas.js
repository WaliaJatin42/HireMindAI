import { z } from "zod";

export const INTERVIEW_STATUS_VALUES = Object.freeze([
  "SCHEDULED",
  "RESCHEDULED",
  "COMPLETED",
  "CANCELLED",
]);

export const INTERVIEW_QUESTION_CATEGORIES = Object.freeze([
  "TECHNICAL",
  "BEHAVIOURAL",
  "FOLLOW_UP",
]);

export const generateInterviewQuestionsSchema = z.object({
  jobId: z.string().min(1),
  candidateId: z.string().min(1).optional(),
  focusTopics: z.array(z.string().trim().min(1).max(60)).max(8).optional().default([]),
  saveScorecard: z.boolean().optional().default(true),
});

export const aiInterviewQuestionsOutputSchema = z.object({
  questions: z
    .array(
      z.object({
        topic: z.string().trim().min(1).max(80),
        category: z.enum(INTERVIEW_QUESTION_CATEGORIES),
        question: z.string().trim().min(5).max(500),
        expectedSignal: z.string().trim().max(400).optional().default(""),
      }),
    )
    .min(1)
    .max(20),
  scorecardCriteria: z
    .array(
      z.object({
        key: z.string().trim().min(1).max(60),
        label: z.string().trim().min(1).max(80),
        description: z.string().trim().max(240).optional().default(""),
        maxScore: z.number().int().min(3).max(10).optional().default(5),
      }),
    )
    .min(1)
    .max(10)
    .optional()
    .default([]),
});

export const aiInterviewSummaryOutputSchema = z.object({
  summary: z.string().trim().min(10).max(1500),
  strengths: z.array(z.string().trim().min(1).max(250)).max(8).default([]),
  concerns: z.array(z.string().trim().min(1).max(250)).max(8).default([]),
  requirementAlignment: z.string().trim().max(600).default(""),
});

export const scheduleInterviewSchema = z
  .object({
    applicationId: z.string().min(1),
    interviewerUserId: z.string().min(1).optional().nullable(),
    title: z.string().trim().min(2).max(160),
    scheduledStart: z.string().min(1),
    scheduledEnd: z.string().min(1),
    timezone: z.string().trim().min(1).max(64).default("UTC"),
    meetingProvider: z.enum(["google_meet", "zoom", "custom"]).default("google_meet"),
    meetingUrl: z.string().url().optional().nullable().or(z.literal("")),
    notes: z.string().trim().max(2000).optional().nullable(),
    idempotencyKey: z.string().trim().min(1).max(120).optional(),
  })
  .refine(
    (data) => {
      const start = new Date(data.scheduledStart).getTime();
      const end = new Date(data.scheduledEnd).getTime();
      return Number.isFinite(start) && Number.isFinite(end) && end > start;
    },
    { message: "End time must be after start time.", path: ["scheduledEnd"] },
  );

export const updateInterviewSchema = z.object({
  title: z.string().trim().min(2).max(160).optional(),
  scheduledStart: z.string().min(1).optional(),
  scheduledEnd: z.string().min(1).optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  status: z.enum(INTERVIEW_STATUS_VALUES).optional(),
  meetingUrl: z.string().url().optional().nullable().or(z.literal("")),
  interviewerUserId: z.string().min(1).optional().nullable(),
  notes: z.string().trim().max(2000).optional().nullable(),
});

export const submitInterviewFeedbackSchema = z.object({
  scorecardId: z.string().min(1).optional().nullable(),
  notes: z.string().trim().min(5).max(5000),
  recommendation: z
    .enum(["STRONG_YES", "YES", "NEUTRAL", "NO", "STRONG_NO"])
    .optional()
    .nullable(),
  generateAiSummary: z.boolean().optional().default(true),
  ratings: z
    .array(
      z.object({
        criterionKey: z.string().trim().min(1).max(60),
        label: z.string().trim().min(1).max(80),
        score: z.number().int().min(1).max(10),
        maxScore: z.number().int().min(3).max(10).default(5),
        comment: z.string().trim().max(500).optional().nullable(),
      }),
    )
    .max(12)
    .optional()
    .default([]),
});
