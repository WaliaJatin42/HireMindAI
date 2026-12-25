import { AppError } from "../api-response.js";
import { hasPermission, PERMISSIONS } from "../permissions.js";

/**
 * Module G: Approved, permission-checked, tenant-scoped tools for the AI recruitment assistant.
 *
 * Security invariants:
 * - Every tool takes the verified `actor` and `prismaClient` directly.
 * - Every tool checks permissions itself before querying.
 * - NO raw SQL is ever generated or executed by the model.
 * - NO email is ever auto-sent; outreach emails are always returned as `draft: true`.
 * - Every query strictly scopes by `actor.organizationId`.
 */
export const ASSISTANT_TOOLS = Object.freeze({
  searchCandidates: {
    name: "searchCandidates",
    description: "Search candidates in the caller's organization by name, email, or skill.",
    requiredPermission: PERMISSIONS.CANDIDATES_READ_ALL,
    async execute({ actor, prismaClient, input = {} }) {
      if (!hasPermission(actor, PERMISSIONS.CANDIDATES_READ_ALL)) {
        throw new AppError("FORBIDDEN", "Not permitted to search all candidates.", 403);
      }
      const query = String(input.query || "").trim();
      const where = {
        organizationId: actor.organizationId,
        ...(query
          ? {
              OR: [
                { fullName: { contains: query, mode: "insensitive" } },
                { email: { contains: query, mode: "insensitive" } },
                {
                  skills: {
                    some: {
                      skill: { name: { contains: query, mode: "insensitive" } },
                    },
                  },
                },
              ],
            }
          : {}),
      };

      const candidates = await prismaClient.candidate.findMany({
        where,
        take: Math.min(20, Math.max(1, Number(input.limit) || 10)),
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          fullName: true,
          email: true,
          location: true,
          totalExperienceYears: true,
          skills: { select: { skill: { select: { name: true } } } },
          applications: {
            select: {
              stage: true,
              job: { select: { title: true } },
            },
          },
        },
      });

      return {
        count: candidates.length,
        candidates: candidates.map((c) => ({
          id: c.id,
          fullName: c.fullName,
          email: c.email,
          location: c.location,
          experienceYears: c.totalExperienceYears,
          skills: c.skills.map((s) => s.skill.name),
          applications: c.applications.map((a) => ({ job: a.job.title, stage: a.stage })),
        })),
      };
    },
  },

  getFunnelFigures: {
    name: "getFunnelFigures",
    description: "Return live database counts for jobs, candidates, and application stages.",
    requiredPermission: PERMISSIONS.ORG_READ,
    async execute({ actor, prismaClient }) {
      if (!hasPermission(actor, PERMISSIONS.ORG_READ)) {
        throw new AppError("FORBIDDEN", "Not permitted to view workspace metrics.", 403);
      }
      const organizationId = actor.organizationId;
      const [totalJobs, publishedJobs, totalCandidates, stageGroups, upcomingInterviews] =
        await Promise.all([
          prismaClient.job.count({ where: { organizationId } }),
          prismaClient.job.count({ where: { organizationId, status: "PUBLISHED" } }),
          prismaClient.candidate.count({ where: { organizationId } }),
          prismaClient.application.groupBy({
            by: ["stage"],
            where: { organizationId },
            _count: { _all: true },
          }),
          prismaClient.interview.count({
            where: {
              organizationId,
              status: { in: ["SCHEDULED", "RESCHEDULED"] },
              scheduledStart: { gte: new Date() },
            },
          }),
        ]);

      const stages = Object.fromEntries(stageGroups.map((g) => [g.stage, g._count._all]));
      return {
        totalJobs,
        publishedJobs,
        totalCandidates,
        upcomingInterviews,
        stages,
      };
    },
  },

  listOpenJobs: {
    name: "listOpenJobs",
    description: "List jobs in the caller's organization with application counts.",
    requiredPermission: PERMISSIONS.JOBS_READ,
    async execute({ actor, prismaClient }) {
      if (!hasPermission(actor, PERMISSIONS.JOBS_READ)) {
        throw new AppError("FORBIDDEN", "Not permitted to read jobs.", 403);
      }
      const jobs = await prismaClient.job.findMany({
        where: { organizationId: actor.organizationId },
        take: 20,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          title: true,
          status: true,
          openings: true,
          publishedAt: true,
          _count: { select: { applications: true } },
        },
      });
      return {
        count: jobs.length,
        jobs: jobs.map((j) => ({
          id: j.id,
          title: j.title,
          status: j.status,
          openings: j.openings,
          applications: j._count.applications,
        })),
      };
    },
  },

  summarizeCandidateEvidence: {
    name: "summarizeCandidateEvidence",
    description: "Return match evidence analyses and resume extraction facts for a candidate.",
    requiredPermission: PERMISSIONS.CANDIDATES_READ_ALL,
    async execute({ actor, prismaClient, input = {} }) {
      if (!hasPermission(actor, PERMISSIONS.CANDIDATES_READ_ALL)) {
        throw new AppError("FORBIDDEN", "Not permitted to view candidate evidence.", 403);
      }
      const candidateId = String(input.candidateId || "").trim();
      const analyses = await prismaClient.candidateMatchAnalysis.findMany({
        where: {
          organizationId: actor.organizationId,
          ...(candidateId ? { candidateId } : {}),
        },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: {
          id: true,
          summary: true,
          advisoryNotice: true,
          requirementItems: true,
          verifyQuestions: true,
          candidate: { select: { fullName: true } },
          job: { select: { title: true } },
        },
      });
      return {
        count: analyses.length,
        analyses: analyses.map((a) => ({
          id: a.id,
          candidate: a.candidate.fullName,
          job: a.job.title,
          summary: a.summary,
          advisoryNotice: a.advisoryNotice,
          requirements: a.requirementItems,
          verifyQuestions: a.verifyQuestions,
        })),
      };
    },
  },

  draftOutreachEmail: {
    name: "draftOutreachEmail",
    description: "Draft a candidate email without sending it. Requires human review before sending.",
    requiredPermission: PERMISSIONS.CANDIDATES_MANAGE,
    async execute({ actor, input = {} }) {
      if (!hasPermission(actor, PERMISSIONS.CANDIDATES_MANAGE)) {
        throw new AppError("FORBIDDEN", "Not permitted to draft candidate emails.", 403);
      }
      const candidateName = String(input.candidateName || "Candidate").trim();
      const jobTitle = String(input.jobTitle || "the open role").trim();
      const purpose = String(input.purpose || "follow up on your application").trim();

      return {
        draft: true,
        sent: false,
        requiresHumanReview: true,
        subject: `Regarding your application for ${jobTitle}`,
        body: [
          `Hi ${candidateName},`,
          "",
          `Thank you for your interest in ${jobTitle} at ${actor.organization?.name || "our team"}.`,
          `We are reaching out to ${purpose}.`,
          "",
          "Please reply with your availability or any questions.",
          "",
          `Best regards,`,
          `${actor.user?.name || "Hiring Team"}`,
        ].join("\n"),
      };
    },
  },
});

/**
 * Simple deterministic intent router choosing approved tools based on the user's message.
 * Keeps tool selection auditable, safe, and functional even without an OpenAI key.
 */
export function selectToolsForPrompt(message) {
  const lower = String(message || "").toLowerCase();
  const calls = [];

  if (/\b(funnel|stats|metrics|count|how many|dashboard|numbers|hired|shortlisted)\b/.test(lower)) {
    calls.push({ tool: "getFunnelFigures", input: {} });
  }
  if (/\b(job|role|vacancy|openings|positions)\b/.test(lower)) {
    calls.push({ tool: "listOpenJobs", input: {} });
  }
  if (/\b(email|draft|write to|outreach|invite email|message to)\b/.test(lower)) {
    const forMatch = message.match(/for\s+([A-Za-z0-9\s\-]{2,40})/i);
    calls.push({
      tool: "draftOutreachEmail",
      input: {
        jobTitle: forMatch?.[1]?.trim() || "the open role",
        purpose: "schedule a conversation about next steps",
      },
    });
  }
  if (/\b(evidence|match|screening|why|resume)\b/.test(lower)) {
    calls.push({ tool: "summarizeCandidateEvidence", input: {} });
  }
  if (/\b(candidate|find|search|react|node|python|developer|engineer|skill)\b/.test(lower)) {
    const skillMatch = message.match(
      /(?:skill|skills|know|knowing|with|named|called|find|search)\s+([A-Za-z0-9+#.\-]{2,30})/i,
    );
    const stopWords = new Set(["the", "me", "for", "all", "our", "any", "who", "candidates", "candidate"]);
    const rawTerm = skillMatch?.[1]?.trim();
    calls.push({
      tool: "searchCandidates",
      input: { query: rawTerm && !stopWords.has(rawTerm.toLowerCase()) ? rawTerm : "" },
    });
  }

  if (calls.length === 0) {
    calls.push({ tool: "getFunnelFigures", input: {} });
  }

  return calls;
}

/**
 * Formats tool outputs into a grounded, concise assistant reply matching database figures.
 */
export function composeAssistantReply(toolResults) {
  const sections = [];

  for (const entry of toolResults) {
    if (entry.error) {
      sections.push(`• ${entry.tool}: ${entry.error}`);
      continue;
    }
    const r = entry.result;
    if (entry.tool === "getFunnelFigures") {
      const stageLines = Object.entries(r.stages || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      sections.push(
        `Live workspace metrics: ${r.totalJobs} total jobs (${r.publishedJobs} published), ${r.totalCandidates} candidates, ${r.upcomingInterviews} upcoming interviews.${stageLines ? ` Pipeline stages — ${stageLines}.` : ""}`,
      );
    } else if (entry.tool === "listOpenJobs") {
      if (r.jobs.length === 0) {
        sections.push("No jobs exist in your workspace yet.");
      } else {
        sections.push(
          `Jobs (${r.count}): ` +
            r.jobs.map((j) => `${j.title} [${j.status}, ${j.applications} apps]`).join("; "),
        );
      }
    } else if (entry.tool === "searchCandidates") {
      if (r.candidates.length === 0) {
        sections.push("No matching candidates found in your organization.");
      } else {
        sections.push(
          `Matching candidates (${r.count}): ` +
            r.candidates
              .map((c) => {
                const skillText = c.skills.length ? ` (${c.skills.slice(0, 4).join(", ")})` : "";
                return `${c.fullName}${skillText}`;
              })
              .join("; "),
        );
      }
    } else if (entry.tool === "summarizeCandidateEvidence") {
      if (r.analyses.length === 0) {
        sections.push("No match analyses found yet. Run AI Screening on a candidate first.");
      } else {
        sections.push(
          `Recent match evidence (${r.count}): ` +
            r.analyses.map((a) => `${a.candidate} × ${a.job}: ${a.summary || "Analyzed"}`).join(" | "),
        );
      }
    } else if (entry.tool === "draftOutreachEmail") {
      sections.push(
        `Email draft (NOT sent — review before sending):\nSubject: ${r.subject}\n\n${r.body}`,
      );
    }
  }

  return sections.join("\n\n");
}
