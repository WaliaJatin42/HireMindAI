import { z } from "zod";
import { APPLICATION_STAGES } from "@/lib/candidates";

export const createCandidateSchema = z.object({
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  phone: z.string().trim().max(40).optional().nullable().or(z.literal("")),
  location: z.string().trim().max(120).optional().nullable().or(z.literal("")),
  totalExperienceYears: z.coerce.number().min(0).max(60).optional().nullable(),
  headline: z.string().trim().max(160).optional().or(z.literal("")),
  summary: z.string().trim().max(4000).optional().or(z.literal("")),
  portfolioUrl: z.string().trim().url().optional().or(z.literal("")),
  githubUrl: z.string().trim().url().optional().or(z.literal("")),
  linkedinUrl: z.string().trim().url().optional().or(z.literal("")),
  skills: z.array(z.string().trim().min(1).max(80)).max(50).default([]),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).default([]),
  consentGranted: z.boolean().default(true),
  allowDuplicate: z.boolean().default(false),
});

export const updateCandidateSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: z.string().trim().max(40).nullable().optional().or(z.literal("")),
  location: z.string().trim().max(120).nullable().optional().or(z.literal("")),
  totalExperienceYears: z.coerce.number().min(0).max(60).nullable().optional(),
  headline: z.string().trim().max(160).nullable().optional().or(z.literal("")),
  summary: z.string().trim().max(4000).nullable().optional().or(z.literal("")),
  portfolioUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
  githubUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
  linkedinUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
  websiteUrl: z.string().trim().url().nullable().optional().or(z.literal("")),
  skills: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  tags: z.array(z.string().trim().min(1).max(50)).max(20).optional(),
  saved: z.boolean().optional(),
  education: z
    .object({
      institution: z.string().trim().min(1).max(160),
      degree: z.string().trim().max(120).optional().or(z.literal("")),
      fieldOfStudy: z.string().trim().max(120).optional().or(z.literal("")),
      startYear: z.coerce.number().int().min(1950).max(2040).optional().nullable(),
      endYear: z.coerce.number().int().min(1950).max(2040).optional().nullable(),
    })
    .optional(),
  experience: z
    .object({
      company: z.string().trim().min(1).max(160),
      title: z.string().trim().min(1).max(160),
      location: z.string().trim().max(120).optional().or(z.literal("")),
      isCurrent: z.boolean().default(false),
      description: z.string().trim().max(2000).optional().or(z.literal("")),
    })
    .optional(),
});

export const mergeCandidateSchema = z.object({
  duplicateId: z.string().trim().min(1, "duplicateId is required"),
});

export const createApplicationSchema = z.object({
  candidateId: z.string().trim().min(1),
  jobId: z.string().trim().min(1),
  coverNote: z.string().trim().max(4000).optional().or(z.literal("")),
});

export const updateApplicationStageSchema = z.object({
  stage: z.enum(APPLICATION_STAGES),
  reason: z.string().trim().max(500).optional().or(z.literal("")),
});

export const createApplicationNoteSchema = z.object({
  body: z.string().trim().min(1, "Note cannot be empty").max(4000),
  isInternal: z.boolean().default(true),
});
