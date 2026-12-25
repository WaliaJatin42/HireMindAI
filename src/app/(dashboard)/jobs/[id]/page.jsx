"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { JobForm } from "@/features/jobs/components/job-form";
import { PageLoader } from "@/components/ui/rise-loader";

export default function JobDetailPage() {
  const { id } = useParams();
  const [job, setJob] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/jobs/${id}`);
        const json = await response.json();
        if (!active) return;
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Could not load job.");
          return;
        }
        setJob(json.data.job);
      } finally {
        if (active) setLoading(false);
      }
    }
    if (id) load();
    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return <PageLoader label="Loading job…" />;
  }

  if (errorMessage || !job) {
    return (
      <div className="space-y-4">
        <p className="text-destructive text-sm">{errorMessage || "Job not found."}</p>
        <Button variant="outline" asChild>
          <Link href="/jobs">Back to jobs</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
          <p className="text-muted-foreground text-sm">
            Version {job.currentVersion} · {job.status}
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link href="/jobs">Back to jobs</Link>
        </Button>
      </div>

      <JobForm initialJob={job} />

      <Card>
        <CardHeader>
          <CardTitle>Version history</CardTitle>
          <CardDescription>Immutable snapshots recorded on every save and state change.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {(job.versions ?? []).map((v) => (
            <div
              key={v.id}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">v{v.version}</span>
                  <Badge variant="outline">{v.status}</Badge>
                  <span className="text-muted-foreground text-xs">{v.changeNote || "Saved"}</span>
                </div>
                <p className="text-muted-foreground mt-0.5 text-xs">
                  By {v.createdBy?.email || "system"}
                </p>
              </div>
              <span className="text-muted-foreground text-xs">
                {new Date(v.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
