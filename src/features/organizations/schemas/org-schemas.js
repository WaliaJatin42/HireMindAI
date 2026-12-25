import { z } from "zod";
import { ORG_ROLE_LIST } from "@/lib/permissions";

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Organisation name must be at least 2 characters").max(100),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Slug must be at least 2 characters")
    .max(63)
    .regex(slugRegex, "Use lowercase letters, numbers, and hyphens only"),
  domain: z
    .string()
    .trim()
    .toLowerCase()
    .max(253)
    .optional()
    .or(z.literal("")),
});

export const updateOrganizationSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    slug: z.string().trim().toLowerCase().min(2).max(63).regex(slugRegex).optional(),
    domain: z.string().trim().toLowerCase().max(253).nullable().optional().or(z.literal("")),
  })
  .refine((val) => Object.keys(val).length > 0, {
    message: "Provide at least one field to update",
  });

export const switchOrganizationSchema = z.object({
  organizationId: z.string().trim().min(1, "organizationId is required"),
});

export const inviteMemberSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  role: z.enum(ORG_ROLE_LIST),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(ORG_ROLE_LIST),
});
