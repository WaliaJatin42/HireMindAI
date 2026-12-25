import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const FUNNEL_STAGES = [
  { key: "APPLIED", label: "Applied", matchStages: ["APPLIED", "UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "OFFER", "HIRED"] },
  { key: "UNDER_REVIEW", label: "Screened", matchStages: ["UNDER_REVIEW", "SHORTLISTED", "INTERVIEW", "OFFER", "HIRED"] },
  { key: "SHORTLISTED", label: "Shortlisted", matchStages: ["SHORTLISTED", "INTERVIEW", "OFFER", "HIRED"] },
  { key: "INTERVIEW", label: "Interviewed", matchStages: ["INTERVIEW", "OFFER", "HIRED"] },
  { key: "HIRED", label: "Hired", matchStages: ["HIRED"] },
];

const ACTIVITY_LABELS = {
  "application.created": { title: "New application submitted", type: "application" },
  "application.stage_changed": { title: "Application stage updated", type: "status" },
  "candidate.created": { title: "Candidate added to pipeline", type: "application" },
  "candidate.uploaded": { title: "Resume uploaded for screening", type: "application" },
  "candidate.merged": { title: "Duplicate candidate records merged", type: "status" },
  "candidate.deleted": { title: "Candidate record permanently deleted", type: "status" },
  "job.created": { title: "New job draft created", type: "job" },
  "job.published": { title: "Job vacancy published", type: "job" },
  "job.closed": { title: "Job vacancy closed", type: "job" },
  "job.updated": { title: "Job details updated", type: "job" },
  "interview.scheduled": { title: "Interview scheduled", type: "interview" },
  "interview.rescheduled": { title: "Interview rescheduled", type: "interview" },
  "interview.cancelled": { title: "Interview cancelled", type: "interview" },
  "interview_feedback.submitted": { title: "Interview feedback submitted", type: "status" },
  "interview_questions.generated": { title: "AI interview guide generated", type: "ai" },
  "billing.plan_changed": { title: "Subscription plan updated", type: "status" },
  "organization.created": { title: "Workspace created", type: "status" },
  "member.invited": { title: "Team invitation sent", type: "application" },
  "member.joined": { title: "Team member joined workspace", type: "status" },
};

function formatActivityRow(event) {
  const meta = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
  const mapped = ACTIVITY_LABELS[event.action] || {
    title: String(event.action || "Workspace event").replaceAll(".", " · ").replaceAll("_", " "),
    type: "status",
  };
  const actorLabel = event.actor?.name || event.actor?.email || "System";
  const detail = meta.title || meta.toStage || meta.planCode || actorLabel;
  return {
    id: event.id,
    action: event.action,
    targetType: event.targetType,
    type: mapped.type,
    title: mapped.title,
    subtitle: detail === actorLabel ? actorLabel : `${detail} · ${actorLabel}`,
    actorLabel,
    createdAt: event.createdAt,
  };
}

/**
 * Module B: Live database-computed dashboard stats, funnel percentages,
 * structured insights, and readable activity feed matching Figma 05 · Hiring dashboard (37:7).
 */
export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const organizationId = actor.organizationId;

    const url = new URL(request.url);
    const rawDays = url.searchParams.get("days") || "30";
    const days = rawDays === "all" ? null : Math.max(1, Math.min(365, Number(rawDays) || 30));
    const now = new Date();
    const periodStart = days ? new Date(now.getTime() - days * 24 * 60 * 60 * 1000) : null;
    const priorStart = days ? new Date(now.getTime() - days * 2 * 24 * 60 * 60 * 1000) : null;
    const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const hasCoreDelegates =
      typeof db.job?.count === "function" &&
      typeof db.candidate?.count === "function" &&
      typeof db.application?.groupBy === "function";

    if (!hasCoreDelegates) {
      throw new AppError(
        "PRISMA_CLIENT_STALE",
        "Prisma client in the running server is outdated. Stop npm run dev, run `npm run db:generate`, then start `npm run dev` again.",
        503,
      );
    }

    const hasInterviewDelegate = typeof db.interview?.count === "function";
    const safeUpcomingInterviews = hasInterviewDelegate
      ? db.interview
          .count({
            where: {
              organizationId,
              status: { in: ["SCHEDULED", "RESCHEDULED"] },
              scheduledStart: { gte: now, lte: next7Days },
            },
          })
          .catch(() => 0)
      : Promise.resolve(0);
    const safeInterviewsNeedingFeedback = hasInterviewDelegate
      ? db.interview
          .count({
            where: {
              organizationId,
              status: "COMPLETED",
              feedbacks: { none: {} },
            },
          })
          .catch(() => 0)
      : Promise.resolve(0);

    const [
      totalJobs,
      publishedJobsCount,
      totalCandidates,
      candidatesInPeriod,
      candidatesPriorPeriod,
      stageGroups,
      openJobs,
      recentActivity,
      upcomingInterviews,
      interviewsNeedingFeedback,
      hiredInPeriod,
    ] = await Promise.all([
      db.job.count({ where: { organizationId } }),
      db.job.count({ where: { organizationId, status: "PUBLISHED" } }),
      db.candidate.count({ where: { organizationId } }),
      periodStart
        ? db.candidate.count({ where: { organizationId, createdAt: { gte: periodStart } } })
        : Promise.resolve(null),
      priorStart && periodStart
        ? db.candidate.count({
            where: { organizationId, createdAt: { gte: priorStart, lt: periodStart } },
          })
        : Promise.resolve(null),
      db.application.groupBy({
        by: ["stage"],
        where: {
          organizationId,
          ...(periodStart ? { appliedAt: { gte: periodStart } } : {}),
        },
        _count: { _all: true },
      }),
      db.job.findMany({
        where: { organizationId, status: "PUBLISHED" },
        select: {
          id: true,
          title: true,
          publishedAt: true,
          createdAt: true,
          _count: { select: { applications: true } },
        },
        orderBy: { publishedAt: "asc" },
      }),
      db.auditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 6,
        include: { actor: { select: { name: true, email: true } } },
      }),
      safeUpcomingInterviews,
      safeInterviewsNeedingFeedback,
      db.application.count({
        where: {
          organizationId,
          stage: "HIRED",
          ...(periodStart ? { updatedAt: { gte: periodStart } } : {}),
        },
      }),
    ]);

    const countsByStage = Object.fromEntries(
      stageGroups.map((g) => [g.stage, g._count._all]),
    );
    const activeApplications = Object.entries(countsByStage)
      .filter(([stage]) => !["HIRED", "REJECTED", "WITHDRAWN"].includes(stage))
      .reduce((sum, [, count]) => sum + count, 0);

    const needReviewCount = countsByStage.APPLIED ?? 0;
    const shortlistedCount = countsByStage.SHORTLISTED ?? 0;
    const hiredCount = countsByStage.HIRED ?? 0;
    const rejectedCount = countsByStage.REJECTED ?? 0;
    const withdrawnCount = countsByStage.WITHDRAWN ?? 0;

    // Cumulative progression funnel matching Figma (`Applied` -> `Screened` -> `Shortlisted` -> `Interviewed` -> `Hired`)
    const stageCountsCumulative = FUNNEL_STAGES.map((stage) => {
      const count = stage.matchStages.reduce((sum, s) => sum + (countsByStage[s] ?? 0), 0);
      return { stage: stage.key, label: stage.label, count };
    });
    const topOfFunnel = stageCountsCumulative[0]?.count ?? 0;
    const funnel = stageCountsCumulative.map((item) => ({
      ...item,
      percent: topOfFunnel > 0 ? Math.round((item.count / topOfFunnel) * 100) : 0,
    }));

    const overallConversionPercent =
      topOfFunnel > 0 ? Number(((hiredCount / topOfFunnel) * 100).toFixed(2)) : 0;

    let candidatesDeltaPercent = null;
    if (candidatesInPeriod !== null && candidatesPriorPeriod !== null && candidatesPriorPeriod > 0) {
      candidatesDeltaPercent = Math.round(
        ((candidatesInPeriod - candidatesPriorPeriod) / candidatesPriorPeriod) * 100,
      );
    }

    // Structured SQL-derived insights matching Figma `AI insights` card slots.
    const mostAppliedJob =
      openJobs.length > 0
        ? [...openJobs].sort((a, b) => b._count.applications - a._count.applications)[0]
        : null;

    const longestOpenJob =
      openJobs.length > 0
        ? openJobs.reduce((oldest, current) => {
            const oldestDate = oldest.publishedAt ?? oldest.createdAt;
            const currentDate = current.publishedAt ?? current.createdAt;
            return currentDate < oldestDate ? current : oldest;
          })
        : null;

    let biggestDropOff = null;
    for (let i = 0; i < funnel.length - 1; i += 1) {
      const from = funnel[i];
      const to = funnel[i + 1];
      const drop = from.count - to.count;
      if (from.count > 0 && drop > 0 && (!biggestDropOff || drop > biggestDropOff.dropCount)) {
        biggestDropOff = {
          fromStage: from.label,
          toStage: to.label.toLowerCase(),
          dropCount: drop,
          dropRatePercent: Math.round((drop / from.count) * 100),
        };
      }
    }

    const daysOpen = longestOpenJob
      ? Math.max(
          0,
          Math.floor(
            (now.getTime() - new Date(longestOpenJob.publishedAt ?? longestOpenJob.createdAt).getTime()) /
              (1000 * 60 * 60 * 24),
          ),
        )
      : null;

    const structuredInsights = [];
    if (mostAppliedJob) {
      structuredInsights.push({
        label: "MOST APPLIED",
        text: `${mostAppliedJob.title} · ${mostAppliedJob._count.applications} applications`,
      });
    }
    if (biggestDropOff) {
      structuredInsights.push({
        label: "BIGGEST DROP-OFF",
        text: `${biggestDropOff.fromStage} → ${biggestDropOff.toStage} · ${biggestDropOff.dropRatePercent}% drop-off`,
      });
    }
    if (longestOpenJob && daysOpen !== null) {
      structuredInsights.push({
        label: "LONGEST OPEN",
        text: `${longestOpenJob.title} · open for ${daysOpen} days`,
      });
    }
    if (interviewsNeedingFeedback > 0) {
      structuredInsights.push({
        label: "BOTTLENECK",
        text: `${interviewsNeedingFeedback} interview${interviewsNeedingFeedback === 1 ? "" : "s"} still need feedback`,
      });
    } else if (needReviewCount > 0) {
      structuredInsights.push({
        label: "BOTTLENECK",
        text: `${needReviewCount} application${needReviewCount === 1 ? "" : "s"} waiting for review`,
      });
    }

    return apiSuccess(
      {
        rangeDays: days ?? "all",
        greetingName: actor.user.name?.split(" ")[0] || "there",
        fullName: actor.user.name || actor.user.email || "Account",
        organizationName: actor.organization?.name ?? "Your workspace",
        kpis: {
          totalJobs,
          publishedJobs: publishedJobsCount,
          totalCandidates,
          candidatesDeltaPercent,
          activeApplications,
          needReviewCount,
          shortlisted: shortlistedCount,
          upcomingInterviews,
          hired: hiredInPeriod,
          hiredTotal: hiredCount,
          rejected: rejectedCount,
          withdrawn: withdrawnCount,
        },
        funnel,
        overallConversion: {
          hires: hiredCount,
          total: topOfFunnel,
          percent: overallConversionPercent,
        },
        structuredInsights,
        insights: structuredInsights.map((i) => `${i.label}: ${i.text}`),
        recentActivity: recentActivity.map(formatActivityRow),
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
