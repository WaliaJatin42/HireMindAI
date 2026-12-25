"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PageLoader } from "@/components/ui/rise-loader";

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    async function loadLogs() {
      try {
        const response = await fetch("/api/organizations/current/audit-logs?limit=50");
        const json = await response.json();
        if (!response.ok) {
          if (active) setErrorMessage(json.error?.message || "Could not load audit logs.");
          return;
        }
        if (active) setLogs(json.data ?? []);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadLogs();
    return () => {
      active = false;
    };
  }, []);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Audit logs</CardTitle>
        <CardDescription>
          Security and membership events scoped strictly to your organization.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <PageLoader label="Loading audit logs…" />
        ) : errorMessage ? (
          <p className="text-destructive text-sm">{errorMessage}</p>
        ) : logs.length === 0 ? (
          <p className="text-muted-foreground text-sm">No audit events yet.</p>
        ) : (
          <div className="divide-y">
            {logs.map((entry) => (
              <div
                key={entry.id}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{entry.action}</Badge>
                    <span className="text-muted-foreground text-xs">
                      {entry.targetType}
                      {entry.targetId ? `:${entry.targetId}` : ""}
                    </span>
                  </div>
                  <p className="text-muted-foreground mt-1 text-xs">
                    By {entry.actor?.email || "system"}
                  </p>
                </div>
                <span className="text-muted-foreground text-xs">
                  {new Date(entry.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
