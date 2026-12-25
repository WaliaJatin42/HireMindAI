"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

export default function ReportsPage() {
  const [report, setReport] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/reports/hiring");
        const json = await res.json();
        if (!res.ok) {
          setErrorMessage(json.error?.message || "Could not load hiring report.");
          return;
        }
        setReport(json.data);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  async function onExportCsv() {
    setExporting(true);
    setErrorMessage("");
    try {
      const res = await fetch("/api/reports/hiring?format=csv");
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setErrorMessage(json.error?.message || "CSV export requires Owner or HR Admin role.");
        return;
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "hiremind-hiring-report.csv";
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return <PageLoader label="Loading hiring analytics…" />;
  }

  if (errorMessage && !report) {
    return <p className="text-destructive text-sm">{errorMessage}</p>;
  }

  const maxFunnel = Math.max(1, ...(report?.funnel?.map((f) => f.count) || [1]));
  const maxSource = Math.max(1, ...(report?.sources?.map((s) => s.count) || [1]));

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <Badge className="bg-accent text-accent-foreground border-transparent">
            Module I · Analytics
          </Badge>
          <h1 className="text-3xl font-semibold tracking-tight">Reports & Hiring Analytics</h1>
          <p className="text-muted-foreground text-sm">
            Unified metric definitions computed from timestamped stage history and job openings.
          </p>
        </div>
        <Button onClick={onExportCsv} disabled={exporting}>
          <Download className="mr-1.5 size-4" />
          {exporting ? "Exporting..." : "Export CSV"}
        </Button>
      </header>

      {errorMessage ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      ) : null}

      {/* KPI cards */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="hm-glass">
          <CardHeader className="pb-2">
            <CardDescription>Total applications</CardDescription>
            <CardTitle className="text-3xl tabular-nums">{report.totals.totalApplications}</CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            Across {report.totals.totalJobs} jobs ({report.totals.publishedJobs} published)
          </CardContent>
        </Card>
        <Card className="hm-glass">
          <CardHeader className="pb-2">
            <CardDescription>Time to hire (avg)</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {report.totals.avgTimeToHireDays != null ? `${report.totals.avgTimeToHireDays}d` : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            Applied → Hired
          </CardContent>
        </Card>
        <Card className="hm-glass">
          <CardHeader className="pb-2">
            <CardDescription>Time to fill (avg)</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {report.totals.avgTimeToFillDays != null ? `${report.totals.avgTimeToFillDays}d` : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            Job opened → Hired
          </CardContent>
        </Card>
        <Card className="hm-glass">
          <CardHeader className="pb-2">
            <CardDescription>Interview conversion</CardDescription>
            <CardTitle className="text-3xl tabular-nums">
              {report.totals.interviewConversionRate != null
                ? `${report.totals.interviewConversionRate}%`
                : "—"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-muted-foreground text-xs">
            {report.totals.totalInterviews} interviews scheduled
          </CardContent>
        </Card>
      </section>

      {/* Single metric definition notice */}
      <Card className="hm-glass bg-accent/30">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Metric definitions</CardTitle>
        </CardHeader>
        <CardContent className="text-muted-foreground space-y-1 text-xs">
          <p>
            <strong>Time to hire:</strong> {report.metricDefinitions.timeToHireDays}
          </p>
          <p>
            <strong>Time to fill:</strong> {report.metricDefinitions.timeToFillDays}
          </p>
          <p>
            <strong>Interview conversion:</strong> {report.metricDefinitions.interviewConversionRate}
          </p>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Funnel breakdown */}
        <Card className="hm-glass">
          <CardHeader>
            <CardTitle className="text-lg">Hiring funnel</CardTitle>
            <CardDescription>Matches dashboard totals</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {report.funnel.map((row) => {
              const pct = row.count === 0 ? 0 : Math.max(4, Math.round((row.count / maxFunnel) * 100));
              return (
                <div key={row.stage} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="font-medium">{row.stage}</span>
                    <span className="tabular-nums text-muted-foreground">{row.count}</span>
                  </div>
                  <div className="bg-secondary h-2 rounded-full overflow-hidden">
                    <div className="bg-primary h-full rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {/* Sources */}
        <Card className="hm-glass">
          <CardHeader>
            <CardTitle className="text-lg">Candidate sources</CardTitle>
            <CardDescription>Attribution across applications</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {report.sources.length === 0 ? (
              <p className="text-muted-foreground text-sm">No applications recorded yet.</p>
            ) : (
              report.sources.map((src) => {
                const pct = Math.max(4, Math.round((src.count / maxSource) * 100));
                return (
                  <div key={src.source} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="font-medium">{src.source}</span>
                      <span className="tabular-nums text-muted-foreground">{src.count}</span>
                    </div>
                    <div className="bg-secondary h-2 rounded-full overflow-hidden">
                      <div className="bg-primary/80 h-full rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Job-wise table */}
      <Card className="hm-glass">
        <CardHeader>
          <CardTitle className="text-lg">Job-wise statistics</CardTitle>
          <CardDescription>Included in CSV export</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-muted-foreground">
                <th className="py-2 pr-4 font-medium">Job</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 font-medium">Openings</th>
                <th className="py-2 pr-4 font-medium">Applications</th>
                <th className="py-2 pr-4 font-medium">Shortlisted</th>
                <th className="py-2 pr-4 font-medium">Interviewed</th>
                <th className="py-2 font-medium">Hired</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {report.applicationsByJob.map((row) => (
                <tr key={row.jobId}>
                  <td className="py-2.5 pr-4 font-medium">{row.title}</td>
                  <td className="py-2.5 pr-4">
                    <Badge variant="outline">{row.status}</Badge>
                  </td>
                  <td className="py-2.5 pr-4 tabular-nums">{row.openings}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{row.applications}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{row.shortlisted}</td>
                  <td className="py-2.5 pr-4 tabular-nums">{row.interviewed}</td>
                  <td className="py-2.5 tabular-nums">{row.hired}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Recruiter workload table */}
      <Card className="hm-glass">
        <CardHeader>
          <CardTitle className="text-lg">Recruiter activity (with workload context)</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {report.recruiterActivity.length === 0 ? (
            <p className="text-muted-foreground text-sm">No recruiter activity recorded yet.</p>
          ) : (
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="py-2 pr-4 font-medium">Member</th>
                  <th className="py-2 pr-4 font-medium">Jobs owned</th>
                  <th className="py-2 pr-4 font-medium">App workload</th>
                  <th className="py-2 font-medium">Stage updates</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.recruiterActivity.map((row) => (
                  <tr key={row.userId}>
                    <td className="py-2.5 pr-4 font-medium">{row.name}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.jobsOwned}</td>
                    <td className="py-2.5 pr-4 tabular-nums">{row.activeApplicationsWorkload}</td>
                    <td className="py-2.5 tabular-nums">{row.stageChangesMade}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
