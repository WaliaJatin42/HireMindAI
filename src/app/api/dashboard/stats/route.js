import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const FUNNEL_ORDER = [
  { key: "APPLIED", label: "Applied" },
  { key: "UNDER_REVIEW", label: "Under review" },
  { key: "SHORTLISTED", label: "Shortlisted" },
  { key: "INTERVIEW", label: "Interview" },
  { key: "OFFER", label: "Offer" },
  { key: "HIRED", label: "Hired" },
];

/**
 * Module B: Real database-computed dashboard stats & bottleneck insights.
 * Includes live upcoming interview count from Module H.
 */
export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const organizationId = actor.organizationId;

    const [
      totalJobs,
      publishedJobsCount,
      totalCandidates,
      stageGroups,
      openJobs,
      recentActivity,
      upcomingInterviews,
    ] = await Promise.all([
      db.job.count({ where: { organizationId } }),
      db.job.count({ where: { organizationId, status: "PUBLISHED" } }),
      db.candidate.count({ where: { organizationId } }),
      db.application.groupBy({
        by: ["stage"],
        where: { organizationId },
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
        take: 8,
        include: { actor: { select: { name: true, email: true } } },
      }),
      db.interview.count({
        where: {
          organizationId,
          status: { in: ["SCHEDULED", "RESCHEDULED"] },
          scheduledStart: { gte: new Date() },
        },
      }),
    ]);

    const countsByStage = Object.fromEntries(
      stageGroups.map((g) => [g.stage, g._count._all]),
    );
    const activeApplications = Object.entries(countsByStage)
      .filter(([stage]) => !["HIRED", "REJECTED", "WITHDRAWN"].includes(stage))
      .reduce((sum, [, count]) => sum + count, 0);

    const shortlistedCount = countsByStage.SHORTLISTED ?? 0;
    const hiredCount = countsByStage.HIRED ?? 0;
    const rejectedCount = countsByStage.REJECTED ?? 0;
    const withdrawnCount = countsByStage.WITHDRAWN ?? 0;

    const funnel = FUNNEL_ORDER.map((item) => ({
      stage: item.key,
      label: item.label,
      count: countsByStage[item.key] ?? 0,
    }));

    // Compute insights directly from database metrics (AI only explains them, never invents them).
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
          toStage: to.label,
          dropCount: drop,
          dropRatePercent: Math.round((drop / from.count) * 100),
        };
      }
    }

    const daysOpen = longestOpenJob
      ? Math.max(
          0,
          Math.floor(
            (Date.now() - new Date(longestOpenJob.publishedAt ?? longestOpenJob.createdAt).getTime()) /
              (1000 * 60 * 60 * 24),
          ),
        )
      : null;

    const insights = [];
    if (mostAppliedJob) {
      insights.push(
        `Most-applied role: ${mostAppliedJob.title} (${mostAppliedJob._count.applications} applications).`,
      );
    }
    if (biggestDropOff) {
      insights.push(
        `Biggest drop-off: ${biggestDropOff.fromStage} → ${biggestDropOff.toStage} (-${biggestDropOff.dropCount}, ${biggestDropOff.dropRatePercent}%).`,
      );
    }
    if (longestOpenJob && daysOpen !== null) {
      insights.push(`Longest-open vacancy: ${longestOpenJob.title} (${daysOpen} days open).`);
    }
    if ((countsByStage.APPLIED ?? 0) > (countsByStage.UNDER_REVIEW ?? 0) + shortlistedCount) {
      insights.push("Bottleneck signal: candidates are accumulating in Applied awaiting review.");
    }

    return apiSuccess(
      {
        greetingName: actor.user.name?.split(" ")[0] || "there",
        organizationName: actor.organization?.name ?? "Your workspace",
        kpis: {
          totalJobs,
          publishedJobs: publishedJobsCount,
          totalCandidates,
          activeApplications,
          shortlisted: shortlistedCount,
          upcomingInterviews,
          hired: hiredCount,
          rejected: rejectedCount,
          withdrawn: withdrawnCount,
        },
        funnel,
        insights,
        recentActivity: recentActivity.map((event) => ({
          id: event.id,
          action: event.action,
          targetType: event.targetType,
          actorLabel: event.actor?.name || event.actor?.email || "System",
          createdAt: event.createdAt,
        })),
      },
      200,
      requestId,
    );
  } catch (error) {
    return apiError(error, requestId);
  }
}
