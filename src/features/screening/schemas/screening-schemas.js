import { z } from "zod";

export const resumeExtractRequestSchema = z.object({
  resumeId: z.string().trim().min(1, "resumeId is required"),
  rawTextOverride: z.string().trim().max(30000).optional(),
  reprocess: z.boolean().default(false),
});

export const resumeExtractionOutputSchema = z.object({
  name: z.string().trim().default(""),
  skills: z.array(z.string().trim().min(1)).max(60).default([]),
  totalExperienceYears: z.coerce.number().min(0).max(60).nullable().optional(),
  roles: z
    .array(
      z.object({
        title: z.string().trim().default(""),
        company: z.string().trim().default(""),
        duration: z.string().trim().default(""),
      }),
    )
    .max(30)
    .default([]),
  education: z
    .array(
      z.object({
        degree: z.string().trim().default(""),
        institution: z.string().trim().default(""),
        year: z.string().trim().default(""),
      }),
    )
    .max(20)
    .default([]),
  certifications: z.array(z.string().trim().min(1)).max(30).default([]),
  warnings: z.array(z.string().trim().min(1)).max(20).default([]),
});

export const matchAnalysisRequestSchema = z.object({
  candidateId: z.string().trim().min(1, "candidateId is required"),
  jobId: z.string().trim().min(1, "jobId is required"),
  resumeId: z.string().trim().optional(),
});

export const matchAnalysisOutputSchema = z.object({
  summary: z.string().trim().min(10).max(2000),
  requirementItems: z
    .array(
      z.object({
        requirement: z.string().trim().min(1),
        type: z.enum(["REQUIRED", "PREFERRED"]).default("REQUIRED"),
        status: z.enum(["FOUND", "NOT_FOUND", "UNCLEAR"]),
        evidenceQuote: z.string().trim().default(""),
        note: z.string().trim().default(""),
      }),
    )
    .min(1)
    .max(60),
  verifyQuestions: z.array(z.string().trim().min(1)).max(15).default([]),
});

export const aiFeedbackSchema = z.object({
  analysisId: z.string().trim().min(1),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  comment: z.string().trim().max(1000).optional(),
  correction: z.any().optional(),
});
