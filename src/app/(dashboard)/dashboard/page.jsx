"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  Briefcase,
  Calendar,
  Check,
  FileText,
  Plus,
  Sparkles,
  Star,
  Users,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageLoader } from "@/components/ui/rise-loader";

const RANGE_OPTIONS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "all", label: "All time" },
];

function getTimeGreeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatActivityTime(iso) {
  const date = new Date(iso);
  const now = new Date();
  const isToday = date.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday = date.toDateString() === yesterday.toDateString();
  const timePart = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (isToday) return `Today, ${timePart}`;
  if (isYesterday) return `Yesterday, ${timePart}`;
  return `${date.toLocaleDateString([], { month: "short", day: "numeric" })}, ${timePart}`;
}

function ActivityIcon({ type }) {
  if (type === "interview") return <Calendar className="size-[15px] text-[#4d48d2]" />;
  if (type === "status") return <Check className="size-[15px] text-[#4d48d2]" />;
  if (type === "ai") return <Sparkles className="size-[15px] text-[#4d48d2]" />;
  if (type === "job") return <Briefcase className="size-[15px] text-[#4d48d2]" />;
  return <FileText className="size-[15px] text-[#4d48d2]" />;
}

/**
 * Exact Hiring dashboard matching Figma 05 · Hiring dashboard (node 37:7) and uploaded screenshot.
 * All KPIs, funnel counts, insights, activity feed, range filter, and feedback controls hit real APIs.
 */
export default function DashboardPage() {
  const router = useRouter();
  const [stats, setStats] = useState(null);
  const [rangeDays, setRangeDays] = useState("30");
  const [rangeMenuOpen, setRangeMenuOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Interactive AI insights controls (Edit / Retry / Give feedback)
  const [insightNotice, setInsightNotice] = useState("");
  const [editingInsights, setEditingInsights] = useState(false);
  const [editedNote, setEditedNote] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const showNotice = useCallback((text) => {
    setInsightNotice(text);
    setTimeout(() => setInsightNotice(""), 3500);
  }, []);

  const fetchStats = useCallback(
    async (days, { isRetry = false } = {}) => {
      if (isRetry) setRefreshing(true);
      try {
        const response = await fetch(`/api/dashboard/stats?days=${encodeURIComponent(days)}`);
        const json = await response.json();
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Could not load dashboard metrics.");
          return;
        }
        setErrorMessage("");
        setStats(json.data);
        if (isRetry) showNotice("Refreshed from live database figures.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [showNotice],
  );

  useEffect(() => {
    let active = true;
    async function init() {
      const response = await fetch(`/api/dashboard/stats?days=${encodeURIComponent(rangeDays)}`);
      const json = await response.json();
      if (!active) return;
      if (!response.ok) {
        if (json.error?.code === "ORGANIZATION_REQUIRED") {
          router.replace("/onboarding");
          return;
        }
        setErrorMessage(json.error?.message || "Could not load dashboard metrics.");
        setLoading(false);
        return;
      }
      setErrorMessage("");
      setStats(json.data);
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, [rangeDays, router]);

  async function onSaveEdit(event) {
    event.preventDefault();
    const trimmed = editedNote.trim();
    setSubmittingFeedback(true);
    try {
      const res = await fetch("/api/dashboard/insights-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: 4,
          comment: "Updated insight note",
          editedSummary: trimmed,
        }),
      });
      if (res.ok) {
        setSavedNote(trimmed);
        setEditingInsights(false);
        showNotice("Insight note saved.");
      }
    } finally {
      setSubmittingFeedback(false);
    }
  }

  async function onSubmitFeedback(event) {
    event.preventDefault();
    setSubmittingFeedback(true);
    try {
      const res = await fetch("/api/dashboard/insights-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: Number(feedbackRating),
          comment: feedbackComment.trim(),
        }),
      });
      if (res.ok) {
        setFeedbackOpen(false);
        setFeedbackComment("");
        showNotice("Thanks — feedback recorded.");
      }
    } finally {
      setSubmittingFeedback(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading hiring overview…" />;
  }

  if (errorMessage || !stats) {
    return (
      <div className="hm-kpi-card space-y-3 rounded-[16px] p-8">
        <p className="text-sm text-[#dc2626]">{errorMessage || "No dashboard data yet."}</p>
        <Button asChild size="sm">
          <Link href="/onboarding">Create your organization</Link>
        </Button>
      </div>
    );
  }

  const activeRangeLabel =
    RANGE_OPTIONS.find((r) => r.value === String(rangeDays))?.label || "Last 30 days";

  const candidateSub =
    stats.kpis.candidatesDeltaPercent !== null && stats.kpis.candidatesDeltaPercent !== undefined
      ? `${stats.kpis.candidatesDeltaPercent >= 0 ? "↑" : "↓"} ${Math.abs(stats.kpis.candidatesDeltaPercent)}% vs. prior period`
      : "Total in workspace";

  const kpiCards = [
    {
      label: "Total jobs",
      value: stats.kpis.totalJobs.toLocaleString(),
      sub: `${stats.kpis.publishedJobs} currently open`,
      subTone: "muted",
      tileBg: "bg-[#eeedff]",
      icon: <Briefcase className="size-[16px] text-[#4d48d2]" />,
    },
    {
      label: "Total candidates",
      value: stats.kpis.totalCandidates.toLocaleString(),
      sub: candidateSub,
      subTone:
        stats.kpis.candidatesDeltaPercent !== null && stats.kpis.candidatesDeltaPercent >= 0
          ? "green"
          : "muted",
      tileBg: "bg-[#dff5eb]",
      icon: <Users className="size-[16px] text-[#17634e]" />,
    },
    {
      label: "Active applications",
      value: stats.kpis.activeApplications.toLocaleString(),
      sub: `${stats.kpis.needReviewCount} need review`,
      subTone: "muted",
      tileBg: "bg-[#eeedff]",
      icon: <FileText className="size-[16px] text-[#4d48d2]" />,
    },
    {
      label: "Shortlisted",
      value: stats.kpis.shortlisted.toLocaleString(),
      sub: `Across ${stats.kpis.publishedJobs} open jobs`,
      subTone: "muted",
      tileBg: "bg-[#eeedff]",
      icon: <Star className="size-[16px] text-[#4d48d2]" />,
    },
    {
      label: "Upcoming interviews",
      value: stats.kpis.upcomingInterviews.toLocaleString(),
      sub: "Next 7 days",
      subTone: "muted",
      tileBg: "bg-[#dff5eb]",
      icon: <Calendar className="size-[16px] text-[#17634e]" />,
    },
    {
      label: "Hired",
      value: stats.kpis.hired.toLocaleString(),
      sub: rangeDays === "all" ? "All time" : "In this period",
      subTone: "muted",
      tileBg: "bg-[#dff5eb]",
      icon: <Check className="size-[16px] text-[#17634e]" />,
    },
  ];

  const insightsList =
    stats.structuredInsights && stats.structuredInsights.length > 0
      ? stats.structuredInsights
      : [];

  return (
    <div className="flex flex-col gap-[20px]">
      {/* Hero Overview Banner matching screenshot */}
      <section className="hm-hero-banner relative z-10 flex min-h-[140px] flex-wrap items-center justify-between gap-4 rounded-[19px] px-[22px] py-[19px]">
        {/* Clip decorative orbit rings inside their own wrapper so dropdowns are never clipped */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-[19px]">
          <Image
            src="/figma/orbit-glass-motif.svg"
            alt=""
            width={480}
            height={180}
            unoptimized
            aria-hidden="true"
            className="absolute -top-[21px] right-0 hidden h-[180px] w-[480px] select-none sm:block"
          />
        </div>

        <div className="relative z-10 flex flex-col gap-[5px]">
          <p className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            RECRUITMENT OVERVIEW &nbsp;/&nbsp; {stats.organizationName}
          </p>
          <h1 className="text-[30px] leading-tight font-bold tracking-tight text-[#18223a] sm:text-[36px]">
            {getTimeGreeting()}, {stats.greetingName}.
          </h1>
          <p className="text-[14px] text-[#526079]">
            Here’s what’s moving across your hiring pipeline.
          </p>
        </div>

        <div className="relative z-10 flex flex-wrap items-center gap-[8px]">
          <div className="relative">
            <button
              type="button"
              onClick={() => setRangeMenuOpen((prev) => !prev)}
              className="flex items-center gap-[7px] rounded-[9px] border border-[#dde4f0] bg-white/90 px-[12px] py-[9px] text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-white"
            >
              <Calendar className="size-[15px] text-[#526079]" />
              {activeRangeLabel}
            </button>
            {rangeMenuOpen ? (
              <div className="absolute right-0 top-11 z-30 w-40 rounded-[10px] border border-[#dde4f0] bg-white p-1 shadow-lg">
                {RANGE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setRangeMenuOpen(false);
                      setRangeDays(opt.value);
                    }}
                    className={`flex w-full rounded-[7px] px-2.5 py-1.5 text-left text-[12px] ${
                      rangeDays === opt.value
                        ? "bg-[#eeedff] font-semibold text-[#4d48d2]"
                        : "text-[#18223a] hover:bg-[#f2f5fc]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <Link
            href="/jobs/new"
            className="flex items-center gap-[7px] rounded-[9px] bg-[#4d48d2] px-[12px] py-[9px] text-[13px] font-semibold text-white transition-opacity hover:opacity-95"
          >
            <Plus className="size-[15px]" />
            Create job
          </Link>
        </div>
      </section>

      {/* 6 KPI Cards */}
      <section className="grid grid-cols-1 gap-[12px] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => (
          <div
            key={kpi.label}
            className="hm-kpi-card flex flex-col gap-[6px] rounded-[14px] px-[13px] py-[14px]"
          >
            <div
              className={`flex size-[28px] items-center justify-center rounded-[9px] ${kpi.tileBg}`}
            >
              {kpi.icon}
            </div>
            <p className="text-[12px] font-semibold text-[#526079]">{kpi.label}</p>
            <p className="text-[26px] leading-none font-bold tabular-nums text-[#18223a]">
              {kpi.value}
            </p>
            <p
              className={`text-[11px] font-medium ${
                kpi.subTone === "green" ? "text-[#17634e]" : "text-[#526079]"
              }`}
            >
              {kpi.sub}
            </p>
          </div>
        ))}
      </section>

      {/* Hiring Funnel + AI Insights (equal height row matching screenshot) */}
      <section className="flex flex-col items-stretch gap-[14px] lg:flex-row">
        {/* Hiring Funnel */}
        <div className="hm-kpi-card flex min-h-[345px] min-w-0 flex-1 flex-col justify-between gap-[15px] rounded-[16px] px-[18px] py-[17px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-col gap-[4px]">
              <h2 className="text-[19px] font-bold text-[#18223a]">Hiring funnel</h2>
              <p className="text-[12px] text-[#526079]">
                Stage progression · {activeRangeLabel.toLowerCase()}
              </p>
            </div>
            <span className="rounded-full bg-[#eeedff] px-[10px] py-[4px] text-[11px] font-semibold text-[#4d48d2]">
              Across all jobs
            </span>
          </div>

          <div className="flex flex-col gap-[15px]">
            {stats.funnel.map((stage, idx) => {
              const barPct = stage.count === 0 ? 0 : Math.max(2, stage.percent);
              const gradient =
                idx === 0
                  ? "linear-gradient(172.95deg, rgb(77, 72, 210) 0%, rgb(141, 134, 247) 76.92%)"
                  : "linear-gradient(164.54deg, rgb(115, 108, 230) 0%, rgb(169, 163, 255) 76.92%)";
              return (
                <div key={stage.stage} className="flex items-center gap-[10px]">
                  <span className="w-[88px] shrink-0 text-[12px] font-semibold text-[#526079]">
                    {stage.label}
                  </span>
                  <div className="h-[19px] flex-1 overflow-hidden rounded-[5px] bg-[#eeedff]">
                    {barPct > 0 ? (
                      <div
                        className="h-full rounded-[5px] transition-all"
                        style={{ width: `${barPct}%`, backgroundImage: gradient }}
                      />
                    ) : null}
                  </div>
                  <span className="w-[36px] shrink-0 text-right text-[12px] font-bold tabular-nums text-[#18223a]">
                    {stage.count}
                  </span>
                  <span className="w-[36px] shrink-0 text-right text-[11px] font-medium tabular-nums text-[#526079]">
                    {stage.percent}%
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center gap-[8px] rounded-[9px] bg-[#f2f5fc] p-[10px]">
            <BarChart3 className="size-[14px] shrink-0 text-[#526079]" />
            <p className="text-[12px] font-medium text-[#526079]">
              {stats.overallConversion.hires} hires from {stats.overallConversion.total}{" "}
              applications · {stats.overallConversion.percent}% overall conversion
            </p>
          </div>
        </div>

        {/* AI Insights Card */}
        <div className="hm-ai-card flex min-h-[345px] w-full shrink-0 flex-col justify-between gap-[10px] rounded-[16px] px-[17px] py-[16px] lg:w-[402px]">
          <div className="flex flex-col gap-[10px]">
            <div className="flex items-center gap-[8px]">
              <span className="flex size-[29px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff]">
                <Sparkles className="size-[15px] text-[#4d48d2]" />
              </span>
              <h2 className="text-[19px] font-bold text-[#18223a]">AI insights</h2>
              <div className="flex-1" />
              <span className="rounded-full bg-[#eeedff] px-[8px] py-[4px] text-[11px] font-semibold text-[#4d48d2]">
                AI generated
              </span>
            </div>

            {insightsList.length === 0 ? (
              <p className="rounded-[10px] bg-white/60 p-3 text-[12px] text-[#526079]">
                Publish a job and collect applications to surface live bottleneck insights.
              </p>
            ) : (
              <div className="flex flex-col gap-[9px]">
                {insightsList.map((item) => (
                  <div key={item.label} className="flex flex-col gap-[2px]">
                    <p className="text-[9px] font-bold tracking-[0.05em] text-[#4d48d2] uppercase">
                      {item.label}
                    </p>
                    <p className="text-[12px] font-medium text-[#18223a]">{item.text}</p>
                  </div>
                ))}
              </div>
            )}

            {savedNote && !editingInsights ? (
              <div className="rounded-[8px] border border-[#dde4f0] bg-white/75 px-2.5 py-2 text-[11px] text-[#18223a]">
                <span className="font-bold text-[#4d48d2]">NOTE: </span>
                {savedNote}
              </div>
            ) : null}

            {editingInsights ? (
              <form onSubmit={onSaveEdit} className="space-y-2 rounded-[10px] bg-white/80 p-2.5">
                <textarea
                  rows={2}
                  value={editedNote}
                  onChange={(e) => setEditedNote(e.target.value)}
                  placeholder="Add team context or override note…"
                  className="w-full rounded-[7px] border border-[#dde4f0] bg-white px-2 py-1.5 text-[12px] text-[#18223a] focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    disabled={submittingFeedback}
                    className="rounded-[7px] bg-[#4d48d2] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Save note
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingInsights(false)}
                    className="rounded-[7px] border border-[#dde4f0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#526079]"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : null}

            {feedbackOpen ? (
              <form onSubmit={onSubmitFeedback} className="space-y-2 rounded-[10px] bg-white/80 p-2.5">
                <div className="flex items-center gap-2 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setFeedbackRating(5)}
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      feedbackRating >= 4
                        ? "bg-[#dff5eb] text-[#17634e]"
                        : "bg-[#f2f5fc] text-[#526079]"
                    }`}
                  >
                    Helpful
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedbackRating(2)}
                    className={`rounded-full px-2.5 py-0.5 font-semibold ${
                      feedbackRating < 4
                        ? "bg-amber-100 text-amber-900"
                        : "bg-[#f2f5fc] text-[#526079]"
                    }`}
                  >
                    Needs work
                  </button>
                </div>
                <input
                  type="text"
                  value={feedbackComment}
                  onChange={(e) => setFeedbackComment(e.target.value)}
                  placeholder="Optional comment…"
                  className="w-full rounded-[7px] border border-[#dde4f0] bg-white px-2 py-1 text-[12px] text-[#18223a] focus:outline-none"
                />
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    disabled={submittingFeedback}
                    className="rounded-[7px] bg-[#4d48d2] px-2.5 py-1 text-[11px] font-semibold text-white"
                  >
                    Submit
                  </button>
                  <button
                    type="button"
                    onClick={() => setFeedbackOpen(false)}
                    className="rounded-[7px] border border-[#dde4f0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#526079]"
                  >
                    Close
                  </button>
                </div>
              </form>
            ) : null}
          </div>

          <div className="flex flex-col gap-[8px] pt-1">
            {insightNotice ? (
              <p className="text-[11px] font-medium text-[#17634e]">{insightNotice}</p>
            ) : null}
            <div className="flex flex-wrap items-center gap-[8px]">
              <button
                type="button"
                onClick={() => {
                  setEditedNote(savedNote);
                  setEditingInsights((prev) => !prev);
                  setFeedbackOpen(false);
                }}
                className="rounded-[9px] border border-[#dde4f0] bg-white/90 px-[12px] py-[8px] text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-white"
              >
                Edit
              </button>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => fetchStats(rangeDays, { isRetry: true })}
                className="rounded-[9px] border border-[#dde4f0] bg-white/90 px-[12px] py-[8px] text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-white disabled:opacity-60"
              >
                {refreshing ? "Refreshing…" : "Retry"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFeedbackOpen((prev) => !prev);
                  setEditingInsights(false);
                }}
                className="rounded-[9px] border border-[#dde4f0] bg-white/90 px-[12px] py-[8px] text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-white"
              >
                Give feedback
              </button>
            </div>
            <p className="text-[10px] font-medium text-[#526079]">
              AI assists. Hiring and rejection decisions stay with people.
            </p>
          </div>
        </div>
      </section>

      {/* Recent Activity Panel matching screenshot */}
      <section className="hm-kpi-card flex flex-col gap-[13px] rounded-[16px] p-[18px]">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[19px] font-bold text-[#18223a]">Recent activity</h2>
          <Link
            href="/settings/audit-logs"
            className="text-[12px] font-semibold text-[#4d48d2] hover:underline"
          >
            View all activity &nbsp;→
          </Link>
        </div>

        {stats.recentActivity.length === 0 ? (
          <p className="py-2 text-[12px] text-[#526079]">No activity recorded yet.</p>
        ) : (
          <div className="flex flex-col gap-[12px]">
            {stats.recentActivity.map((item) => (
              <div key={item.id} className="flex h-[36px] items-center gap-[10px]">
                <span className="flex size-[27px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff]">
                  <ActivityIcon type={item.type} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-[2px]">
                  <p className="truncate text-[12px] font-semibold text-[#18223a]">
                    {item.title}
                  </p>
                  <p className="truncate text-[11px] text-[#526079]">{item.subtitle}</p>
                </div>
                <span className="shrink-0 text-[11px] font-medium text-[#526079]">
                  {formatActivityTime(item.createdAt)}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
