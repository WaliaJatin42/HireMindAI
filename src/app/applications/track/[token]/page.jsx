"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

export default function ApplicationTrackingPage() {
  const { token } = useParams();
  const [statusData, setStatusData] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch(`/api/public/applications/track/${encodeURIComponent(token)}`);
        const json = await response.json();
        if (!active) return;
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Tracking link is invalid or expired.");
          return;
        }
        setStatusData(json.data);
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) load();
    return () => {
      active = false;
    };
  }, [token]);

  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-6 py-16">
      <Card>
        <CardHeader>
          <CardTitle>Application status</CardTitle>
          <CardDescription>
            {statusData ? `${statusData.jobTitle} at ${statusData.organizationName}` : "HireMind AI"}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {loading ? (
            <PageLoader compact label="Loading application status…" />
          ) : errorMessage ? (
            <p className="text-destructive text-sm">{errorMessage}</p>
          ) : statusData ? (
            <>
              <div className="flex items-center justify-between rounded-md border p-4">
                <span className="text-sm font-medium">Current stage</span>
                <Badge>{statusData.stageLabel}</Badge>
              </div>
              <div className="space-y-3">
                <h2 className="text-sm font-semibold">Timeline</h2>
                <ol className="divide-y rounded-md border">
                  {statusData.timeline.map((step, idx) => (
                    <li key={idx} className="flex items-center justify-between px-4 py-3 text-sm">
                      <span className="font-medium">{step.label}</span>
                      <span className="text-muted-foreground text-xs">
                        {new Date(step.changedAt).toLocaleString()}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </main>
  );
}
