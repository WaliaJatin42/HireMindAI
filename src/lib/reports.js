import { escapeCsvCell } from "./candidates.js";

/**
 * Single authoritative metric definitions for Module I (Reports & Analytics).
 */
export const METRIC_DEFINITIONS = Object.freeze({
  timeToHireDays:
    "Calendar days from application submitted (appliedAt) to first HIRED stage transition.",
  timeToFillDays:
    "Calendar days from job opening (publishedAt, falling back to createdAt) to first HIRED stage transition.",
  interviewConversionRate:
    "Percentage of applications reaching INTERVIEW that subsequently reached OFFER or HIRED.",
});

function diffDays(later, earlier) {
  const ms = new Date(later).getTime() - new Date(earlier).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 0;
  return Number((ms / (1000 * 60 * 60 * 24)).toFixed(1));
}

function average(nums) {
  if (!nums.length) return null;
  const sum = nums.reduce((acc, n) => acc + n, 0);
  return Number((sum / nums.length).toFixed(1));
}

/**
 * Computes hiring reports directly from normalized records so totals match the dashboard.
 */
export function buildHiringReportData({ jobs, applications, stageHistory, interviews }) {
  const hiredAtByApp = new Map();
  const interviewedApps = new Set();
  const offerOrHiredAfterInterview = new Set();

  for (const h of stageHistory) {
    if (h.toStage === "HIRED" && !hiredAtByApp.has(h.applicationId)) {
      hiredAtByApp.set(h.applicationId, h.changedAt);
    }
    if (h.toStage === "INTERVIEW") {
      interviewedApps.add(h.applicationId);
    }
  }

  const jobMap = new Map(jobs.map((j) => [j.id, j]));
  const funnelCounts = {
    APPLIED: 0,
    UNDER_REVIEW: 0,
    SHORTLISTED: 0,
    INTERVIEW: 0,
    OFFER: 0,
    HIRED: 0,
    REJECTED: 0,
    WITHDRAWN: 0,
  };

  const sourcesMap = new Map();
  const monthlyMap = new Map();
  const timeToHireValues = [];
  const timeToFillValues = [];
  const appsByJobMap = new Map();

  for (const app of applications) {
    if (funnelCounts[app.stage] !== undefined) {
      funnelCounts[app.stage] += 1;
    }

    const sourceName = app.source?.name || "Direct / Unattributed";
    sourcesMap.set(sourceName, (sourcesMap.get(sourceName) || 0) + 1);

    const monthKey = new Date(app.appliedAt).toISOString().slice(0, 7);
    const monthEntry = monthlyMap.get(monthKey) || { month: monthKey, applications: 0, hired: 0 };
    monthEntry.applications += 1;
    if (app.stage === "HIRED") {
      monthEntry.hired += 1;
    }
    monthlyMap.set(monthKey, monthEntry);

    const jobStats = appsByJobMap.get(app.jobId) || {
      jobId: app.jobId,
      title: jobMap.get(app.jobId)?.title || "Unknown job",
      status: jobMap.get(app.jobId)?.status || "DRAFT",
      openings: jobMap.get(app.jobId)?.openings || 0,
      applications: 0,
      shortlisted: 0,
      interviewed: 0,
      hired: 0,
    };
    jobStats.applications += 1;
    if (app.stage === "SHORTLISTED") jobStats.shortlisted += 1;
    if (app.stage === "INTERVIEW" || interviewedApps.has(app.id)) jobStats.interviewed += 1;
    if (app.stage === "HIRED") jobStats.hired += 1;
    appsByJobMap.set(app.jobId, jobStats);

    if (interviewedApps.has(app.id) && ["OFFER", "HIRED"].includes(app.stage)) {
      offerOrHiredAfterInterview.add(app.id);
    }

    const hiredAt = hiredAtByApp.get(app.id);
    if (hiredAt) {
      timeToHireValues.push(diffDays(hiredAt, app.appliedAt));
      const job = jobMap.get(app.jobId);
      if (job) {
        const openDate = job.publishedAt || job.createdAt;
        timeToFillValues.push(diffDays(hiredAt, openDate));
      }
    }
  }

  // Ensure jobs with zero applications still show up in job-wise stats.
  for (const job of jobs) {
    if (!appsByJobMap.has(job.id)) {
      appsByJobMap.set(job.id, {
        jobId: job.id,
        title: job.title,
        status: job.status,
        openings: job.openings,
        applications: 0,
        shortlisted: 0,
        interviewed: 0,
        hired: 0,
      });
    }
  }

  // Recruiter workload context: jobs owned + stage changes made
  const recruiterMap = new Map();
  for (const job of jobs) {
    if (!job.createdBy) continue;
    const key = job.createdBy.id;
    const row = recruiterMap.get(key) || {
      userId: key,
      name: job.createdBy.name || job.createdBy.email,
      jobsOwned: 0,
      activeApplicationsWorkload: 0,
      stageChangesMade: 0,
    };
    row.jobsOwned += 1;
    row.activeApplicationsWorkload += appsByJobMap.get(job.id)?.applications || 0;
    recruiterMap.set(key, row);
  }
  for (const h of stageHistory) {
    if (!h.changedBy) continue;
    const key = h.changedBy.id;
    const row = recruiterMap.get(key) || {
      userId: key,
      name: h.changedBy.name || h.changedBy.email,
      jobsOwned: 0,
      activeApplicationsWorkload: 0,
      stageChangesMade: 0,
    };
    row.stageChangesMade += 1;
    recruiterMap.set(key, row);
  }

  const interviewConversionRate =
    interviewedApps.size > 0
      ? Number(((offerOrHiredAfterInterview.size / interviewedApps.size) * 100).toFixed(1))
      : null;

  return {
    metricDefinitions: METRIC_DEFINITIONS,
    totals: {
      totalJobs: jobs.length,
      publishedJobs: jobs.filter((j) => j.status === "PUBLISHED").length,
      totalApplications: applications.length,
      totalInterviews: interviews.length,
      totalHired: funnelCounts.HIRED,
      avgTimeToHireDays: average(timeToHireValues),
      avgTimeToFillDays: average(timeToFillValues),
      interviewConversionRate,
    },
    funnel: Object.entries(funnelCounts).map(([stage, count]) => ({ stage, count })),
    sources: [...sourcesMap.entries()]
      .map(([source, count]) => ({ source, count }))
      .sort((a, b) => b.count - a.count),
    applicationsByJob: [...appsByJobMap.values()].sort((a, b) => b.applications - a.applications),
    recruiterActivity: [...recruiterMap.values()].sort(
      (a, b) => b.stageChangesMade - a.stageChangesMade,
    ),
    monthlyTrend: [...monthlyMap.values()].sort((a, b) => a.month.localeCompare(b.month)),
  };
}

/**
 * Generates a formula-safe CSV export of the job-wise hiring report.
 */
export function buildReportCsv(report) {
  const header = [
    "Job Title",
    "Status",
    "Openings",
    "Applications",
    "Shortlisted",
    "Interviewed",
    "Hired",
  ];
  const rows = report.applicationsByJob.map((row) =>
    [
      row.title,
      row.status,
      row.openings,
      row.applications,
      row.shortlisted,
      row.interviewed,
      row.hired,
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [header.map(escapeCsvCell).join(","), ...rows].join("\n");
}
