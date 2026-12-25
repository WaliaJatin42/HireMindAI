import { z } from "zod";

export const EMPLOYMENT_TYPES = [
  "FULL_TIME",
  "PART_TIME",
  "CONTRACT",
  "INTERNSHIP",
  "TEMPORARY",
];

export const WORK_MODES = ["ONSITE", "HYBRID", "REMOTE"];
export const JOB_STATUS_VALUES = ["DRAFT", "PUBLISHED", "CLOSED"];

export const jobLocationSchema = z.object({
  label: z.string().trim().min(1, "Location label is required").max(120),
  city: z.string().trim().max(80).optional().or(z.literal("")),
  country: z.string().trim().max(80).optional().or(z.literal("")),
  workMode: z.enum(WORK_MODES).default("ONSITE"),
});

export const createDepartmentSchema = z.object({
  name: z.string().trim().min(2, "Department name must be at least 2 characters").max(80),
});

const baseJobFields = {
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(140),
  departmentId: z.string().trim().optional().nullable().or(z.literal("")),
  employmentType: z.enum(EMPLOYMENT_TYPES).default("FULL_TIME"),
  experienceMinYears: z.coerce.number().int().min(0).max(50).optional().nullable(),
  experienceMaxYears: z.coerce.number().int().min(0).max(60).optional().nullable(),
  salaryMin: z.coerce.number().int().min(0).optional().nullable(),
  salaryMax: z.coerce.number().int().min(0).optional().nullable(),
  salaryCurrency: z.string().trim().toUpperCase().length(3).default("USD"),
  description: z.string().trim().min(20, "Description must be at least 20 characters").max(10000),
  responsibilities: z.array(z.string().trim().min(1).max(500)).max(30).default([]),
  education: z.string().trim().max(300).optional().nullable().or(z.literal("")),
  interviewTopics: z.array(z.string().trim().min(1).max(300)).max(20).default([]),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  preferredSkills: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  locations: z.array(jobLocationSchema).max(10).default([]),
  openings: z.coerce.number().int().min(1).max(500).default(1),
  deadline: z.string().optional().nullable().or(z.literal("")),
  aiGenerated: z.boolean().default(false),
  confirmAiReview: z.boolean().default(false),
  status: z.enum(JOB_STATUS_VALUES).default("DRAFT"),
  changeNote: z.string().trim().max(240).optional().or(z.literal("")),
};

const refineRanges = (data, ctx) => {
  if (
    data.experienceMinYears != null &&
    data.experienceMaxYears != null &&
    data.experienceMaxYears < data.experienceMinYears
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["experienceMaxYears"],
      message: "Max experience must be greater than or equal to min experience",
    });
  }
  if (data.salaryMin != null && data.salaryMax != null && data.salaryMax < data.salaryMin) {
    ctx.addIssue({
      code: "custom",
      path: ["salaryMax"],
      message: "Max salary must be greater than or equal to min salary",
    });
  }
};

export const createJobSchema = z.object(baseJobFields).superRefine(refineRanges);

export const updateJobSchema = z
  .object({
    title: baseJobFields.title.optional(),
    departmentId: baseJobFields.departmentId,
    employmentType: z.enum(EMPLOYMENT_TYPES).optional(),
    experienceMinYears: baseJobFields.experienceMinYears,
    experienceMaxYears: baseJobFields.experienceMaxYears,
    salaryMin: baseJobFields.salaryMin,
    salaryMax: baseJobFields.salaryMax,
    salaryCurrency: baseJobFields.salaryCurrency.optional(),
    description: baseJobFields.description.optional(),
    responsibilities: baseJobFields.responsibilities.optional(),
    education: baseJobFields.education,
    interviewTopics: baseJobFields.interviewTopics.optional(),
    requiredSkills: baseJobFields.requiredSkills.optional(),
    preferredSkills: baseJobFields.preferredSkills.optional(),
    locations: baseJobFields.locations.optional(),
    openings: baseJobFields.openings.optional(),
    deadline: baseJobFields.deadline,
    confirmAiReview: z.boolean().optional(),
    status: z.enum(JOB_STATUS_VALUES).optional(),
    changeNote: baseJobFields.changeNote,
  })
  .superRefine(refineRanges);

export const generateJobPromptSchema = z.object({
  prompt: z
    .string()
    .trim()
    .min(5, "Enter at least a short one-line role prompt")
    .max(500, "Prompt is too long (max 500 characters)"),
  departmentName: z.string().trim().max(80).optional().or(z.literal("")),
  location: z.string().trim().max(120).optional().or(z.literal("")),
});

/**
 * Strict Zod schema validating OpenAI structured JSON output for `job-generator`.
 */
export const aiGeneratedJobSchema = z.object({
  title: z.string().trim().min(2).max(140),
  employmentType: z.enum(EMPLOYMENT_TYPES).default("FULL_TIME"),
  experienceMinYears: z.coerce.number().int().min(0).max(50).default(0),
  experienceMaxYears: z.coerce.number().int().min(0).max(60).default(3),
  education: z.string().trim().max(300).default(""),
  description: z.string().trim().min(20).max(10000),
  responsibilities: z.array(z.string().trim().min(1).max(500)).min(1).max(20),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).min(1).max(20),
  preferredSkills: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  interviewTopics: z.array(z.string().trim().min(1).max(300)).min(1).max(15),
});
