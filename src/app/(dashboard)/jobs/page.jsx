"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

const STATUS_TABS = ["ALL", "DRAFT", "PUBLISHED", "CLOSED"];

export default function JobsPage() {
  const [jobs, setJobs] = useState([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [orgSlug, setOrgSlug] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setErrorMessage("");
      try {
        const query = statusFilter === "ALL" ? "" : `?status=${statusFilter}`;
        const [jobsRes, orgRes] = await Promise.all([
          fetch(`/api/jobs${query}`),
          fetch("/api/organizations/current"),
        ]);
        const jobsJson = await jobsRes.json();
        if (!active) return;
        if (!jobsRes.ok) {
          setErrorMessage(jobsJson.error?.message || "Could not load jobs.");
          return;
        }
        setJobs(jobsJson.data ?? []);
        if (orgRes.ok) {
          const orgJson = await orgRes.json();
          setOrgSlug(orgJson.data.organization?.slug ?? "");
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [statusFilter]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Jobs</h1>
          <p className="text-muted-foreground text-sm">
            Draft, review AI-generated vacancies, and publish to your public career page.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {orgSlug ? (
            <Button variant="outline" asChild>
              <Link href={`/careers/${orgSlug}`} target="_blank">
                Public career page
              </Link>
            </Button>
          ) : null}
          <Button asChild>
            <Link href="/jobs/new">New job</Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <Button
            key={tab}
            variant={statusFilter === tab ? "default" : "outline"}
            size="sm"
            onClick={() => setStatusFilter(tab)}
          >
            {tab === "ALL" ? "All" : tab.charAt(0) + tab.slice(1).toLowerCase()}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Vacancies</CardTitle>
          <CardDescription>{jobs.length} job(s) shown</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <PageLoader label="Loading jobs…" />
          ) : errorMessage ? (
            <p className="text-destructive text-sm">{errorMessage}</p>
          ) : jobs.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              No jobs found. Create one manually or from a one-line AI prompt.
            </p>
          ) : (
            <div className="divide-y">
              {jobs.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/jobs/${job.id}`} className="font-medium hover:underline">
                        {job.title}
                      </Link>
                      <Badge
                        variant={
                          job.status === "PUBLISHED"
                            ? "default"
                            : job.status === "CLOSED"
                              ? "destructive"
                              : "secondary"
                        }
                      >
                        {job.status}
                      </Badge>
                      {job.aiGenerated && !job.aiReviewedAt ? (
                        <Badge variant="outline">AI review needed</Badge>
                      ) : null}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {job.department?.name || "No department"} · {job.employmentType} ·{" "}
                      {job.openings} opening(s) · v{job.currentVersion}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/jobs/${job.id}`}>Open</Link>
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
