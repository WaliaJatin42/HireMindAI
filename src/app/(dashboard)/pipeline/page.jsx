"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

const PIPELINE_STAGES = [
  { key: "APPLIED", label: "Applied" },
  { key: "UNDER_REVIEW", label: "Under review" },
  { key: "SHORTLISTED", label: "Shortlisted" },
  { key: "INTERVIEW", label: "Interview" },
  { key: "OFFER", label: "Offer" },
  { key: "HIRED", label: "Hired" },
  { key: "REJECTED", label: "Rejected" },
  { key: "WITHDRAWN", label: "Withdrawn" },
];

export default function PipelinePage() {
  const [applications, setApplications] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [selectedJobId, setSelectedJobId] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const loadPipeline = useCallback(async (jobId = "") => {
    setLoading(true);
    setErrorMessage("");
    try {
      const qs = jobId ? `?jobId=${encodeURIComponent(jobId)}` : "";
      const [appsRes, jobsRes] = await Promise.all([
        fetch(`/api/applications${qs}`),
        fetch("/api/jobs?limit=100"),
      ]);
      const appsJson = await appsRes.json();
      if (!appsRes.ok) {
        setErrorMessage(appsJson.error?.message || "Could not load pipeline.");
        return;
      }
      setApplications(appsJson.data ?? []);
      if (jobsRes.ok) {
        const jobsJson = await jobsRes.json();
        setJobs(jobsJson.data ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [appsRes, jobsRes] = await Promise.all([
          fetch("/api/applications"),
          fetch("/api/jobs?limit=100"),
        ]);
        const appsJson = await appsRes.json();
        if (!active) return;
        if (!appsRes.ok) {
          setErrorMessage(appsJson.error?.message || "Could not load pipeline.");
          return;
        }
        setApplications(appsJson.data ?? []);
        if (jobsRes.ok) {
          const jobsJson = await jobsRes.json();
          setJobs(jobsJson.data ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onMoveStage(applicationId, stage) {
    setErrorMessage("");
    const response = await fetch(`/api/applications/${applicationId}/stage`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    if (!response.ok) {
      const json = await response.json();
      setErrorMessage(json.error?.message || "Could not move stage.");
      return;
    }
    await loadPipeline(selectedJobId);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pipeline</h1>
          <p className="text-muted-foreground text-sm">
            Move candidates through hiring stages with full audit and stage history.
          </p>
        </div>
        <select
          aria-label="Filter by job"
          value={selectedJobId}
          onChange={(e) => {
            setSelectedJobId(e.target.value);
            loadPipeline(e.target.value);
          }}
          className="border-input bg-background h-9 rounded-md border px-3 text-sm"
        >
          <option value="">All jobs</option>
          {jobs.map((job) => (
            <option key={job.id} value={job.id}>
              {job.title}
            </option>
          ))}
        </select>
      </div>

      {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

      {loading ? (
        <PageLoader label="Loading pipeline…" />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {PIPELINE_STAGES.map((stage) => {
            const stageApps = applications.filter((a) => a.stage === stage.key);
            return (
              <Card key={stage.key} className="min-h-40">
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-sm">{stage.label}</CardTitle>
                    <Badge variant="secondary">{stageApps.length}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-3">
                  {stageApps.length === 0 ? (
                    <p className="text-muted-foreground text-xs">No candidates</p>
                  ) : (
                    stageApps.map((app) => (
                      <div key={app.id} className="space-y-2 rounded-md border p-3 text-xs">
                        <div>
                          <Link
                            href={`/candidates/${app.candidate.id}`}
                            className="font-medium hover:underline"
                          >
                            {app.candidate.fullName}
                          </Link>
                          <p className="text-muted-foreground">{app.job.title}</p>
                        </div>
                        <select
                          aria-label={`Move ${app.candidate.fullName}`}
                          value={app.stage}
                          onChange={(e) => onMoveStage(app.id, e.target.value)}
                          className="border-input bg-background h-7 w-full rounded border px-1.5 text-xs"
                        >
                          {PIPELINE_STAGES.map((s) => (
                            <option key={s.key} value={s.key}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
