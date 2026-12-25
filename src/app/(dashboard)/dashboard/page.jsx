"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/dashboard/stats");
        const json = await response.json();
        if (!active) return;
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Could not load dashboard metrics.");
          return;
        }
        setStats(json.data);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="text-muted-foreground text-sm">Loading hiring overview...</p>;
  }

  if (errorMessage || !stats) {
    return (
      <Card>
        <CardContent className="space-y-3 py-8">
          <p className="text-destructive text-sm">{errorMessage || "No dashboard data yet."}</p>
          <Button asChild size="sm">
            <Link href="/onboarding">Create your organization</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const kpiCards = [
    { label: "Total jobs", value: stats.kpis.totalJobs, sub: `${stats.kpis.publishedJobs} published` },
    { label: "Total candidates", value: stats.kpis.totalCandidates, sub: "Tenant-scoped" },
    { label: "Active applications", value: stats.kpis.activeApplications, sub: "In pipeline" },
    { label: "Shortlisted", value: stats.kpis.shortlisted, sub: "Ready for interview" },
    { label: "Upcoming interviews", value: stats.kpis.upcomingInterviews, sub: "Scheduled" },
    { label: "Hired", value: stats.kpis.hired, sub: "Completed hires" },
  ];

  const maxFunnel = Math.max(1, ...stats.funnel.map((s) => s.count));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wider">
            {stats.organizationName}
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            Good day, {stats.greetingName}.
          </h1>
          <p className="text-muted-foreground text-sm">
            Live hiring metrics calculated directly from your database.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/candidates">Upload resumes</Link>
          </Button>
          <Button asChild>
            <Link href="/jobs/new">New job</Link>
          </Button>
        </div>
      </header>

      {/* 6 KPI cards matching Figma 05 · Hiring dashboard */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
        {kpiCards.map((kpi) => (
          <Card key={kpi.label} className="hm-glass gap-2 py-4">
            <CardHeader className="px-4">
              <CardDescription className="text-xs">{kpi.label}</CardDescription>
              <CardTitle className="text-2xl font-semibold tabular-nums">{kpi.value}</CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <p className="text-muted-foreground text-[11px]">{kpi.sub}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Hiring funnel */}
        <Card className="hm-glass lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-lg">Hiring funnel</CardTitle>
            <CardDescription>Stage distribution across all active jobs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {stats.funnel.map((stage) => {
              const widthPct = stage.count === 0 ? 0 : Math.max(4, Math.round((stage.count / maxFunnel) * 100));
              return (
                <div key={stage.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium">{stage.label}</span>
                    <span className="text-muted-foreground tabular-nums">{stage.count}</span>
                  </div>
                  <div className="bg-secondary h-2.5 w-full overflow-hidden rounded-full">
                    <div
                      className="bg-primary h-full rounded-full transition-all"
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Computed insights */}
        <Card className="hm-glass">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">Pipeline insights</CardTitle>
              <Badge className="bg-accent text-accent-foreground border-transparent">Live</Badge>
            </div>
            <CardDescription>Computed from SQL metrics</CardDescription>
          </CardHeader>
          <CardContent>
            {stats.insights.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Publish a job and collect applications to surface funnel insights.
              </p>
            ) : (
              <ul className="space-y-3 text-sm">
                {stats.insights.map((insight, idx) => (
                  <li key={idx} className="bg-secondary/70 rounded-lg p-3 leading-snug">
                    {insight}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Recent activity */}
      <Card className="hm-glass">
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-lg">Recent activity</CardTitle>
            <CardDescription>Latest organization audit events</CardDescription>
          </div>
          <Button variant="ghost" size="sm" asChild>
            <Link href="/settings/audit-logs">View all</Link>
          </Button>
        </CardHeader>
        <CardContent>
          {stats.recentActivity.length === 0 ? (
            <p className="text-muted-foreground text-sm">No activity recorded yet.</p>
          ) : (
            <div className="divide-y">
              {stats.recentActivity.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-1 py-3 text-sm sm:flex-row sm:items-center"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{item.action}</Badge>
                    <span className="text-muted-foreground text-xs">{item.actorLabel}</span>
                  </div>
                  <span className="text-muted-foreground text-xs">
                    {new Date(item.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
