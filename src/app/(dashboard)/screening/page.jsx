"use client";

import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";

export default function ScreeningPage() {
  const [candidates, setCandidates] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [analyses, setAnalyses] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [selectedCandidateId, setSelectedCandidateId] = useState("");
  const [selectedJobId, setSelectedJobId] = useState("");
  const [running, setRunning] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const loadAll = useCallback(async () => {
    const [candRes, jobsRes, matchRes] = await Promise.all([
      fetch("/api/candidates?limit=100"),
      fetch("/api/jobs?limit=100"),
      fetch("/api/ai/match-analysis"),
    ]);
    if (candRes.ok) {
      const json = await candRes.json();
      setCandidates(json.data ?? []);
    }
    if (jobsRes.ok) {
      const json = await jobsRes.json();
      setJobs(json.data ?? []);
    }
    if (matchRes.ok) {
      const json = await matchRes.json();
      setAnalyses(json.data.analyses ?? []);
      setTasks(json.data.tasks ?? []);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const [candRes, jobsRes, matchRes] = await Promise.all([
        fetch("/api/candidates?limit=100"),
        fetch("/api/jobs?limit=100"),
        fetch("/api/ai/match-analysis"),
      ]);
      if (!active) return;
      if (candRes.ok) setCandidates((await candRes.json()).data ?? []);
      if (jobsRes.ok) setJobs((await jobsRes.json()).data ?? []);
      if (matchRes.ok) {
        const json = await matchRes.json();
        setAnalyses(json.data.analyses ?? []);
        setTasks(json.data.tasks ?? []);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onRunMatch() {
    if (!selectedCandidateId || !selectedJobId) {
      setErrorMessage("Select both a candidate and a job first.");
      return;
    }
    setRunning(true);
    setErrorMessage("");
    setSuccessMessage("");
    try {
      const response = await fetch("/api/ai/match-analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateId: selectedCandidateId, jobId: selectedJobId }),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not run match analysis.");
        return;
      }
      setSuccessMessage("Evidence analysis completed (advisory only — human review required).");
      await loadAll();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">AI Resume Screening</h1>
          <Badge className="bg-accent text-accent-foreground border-transparent">Advisory only</Badge>
        </div>
        <p className="text-muted-foreground text-sm">
          Evidence-backed comparison of resume text against job requirements. Every “FOUND” item is
          verified verbatim — no automatic rejection or hiring decision is ever made.
        </p>
      </header>

      <Card className="hm-glass">
        <CardHeader>
          <CardTitle>Run evidence match analysis</CardTitle>
          <CardDescription>
            Resume text is treated strictly as untrusted data. Protected traits are never inferred.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="match-candidate">Candidate</Label>
              <select
                id="match-candidate"
                value={selectedCandidateId}
                onChange={(e) => setSelectedCandidateId(e.target.value)}
                className="border-input bg-card h-9 w-full rounded-lg border px-3 text-sm"
              >
                <option value="">Choose candidate</option>
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.fullName} ({c.email})
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="match-job">Job</Label>
              <select
                id="match-job"
                value={selectedJobId}
                onChange={(e) => setSelectedJobId(e.target.value)}
                className="border-input bg-card h-9 w-full rounded-lg border px-3 text-sm"
              >
                <option value="">Choose job</option>
                {jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end">
              <Button onClick={onRunMatch} disabled={running} className="w-full">
                {running ? "Analyzing..." : "Compare evidence"}
              </Button>
            </div>
          </div>

          {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
          {successMessage ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-4">
        {analyses.length === 0 ? (
          <Card className="hm-glass">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No screening analyses yet. Upload a readable resume and select a job with required
              skills above.
            </CardContent>
          </Card>
        ) : (
          analyses.map((analysis) => (
            <Card key={analysis.id} className="hm-glass">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg">
                      {analysis.candidate.fullName} → {analysis.job.title}
                    </CardTitle>
                    <CardDescription>{analysis.summary}</CardDescription>
                  </div>
                  <Badge variant="outline">{analysis.advisoryNotice}</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="divide-y rounded-lg border">
                  {(analysis.requirementItems ?? []).map((item, idx) => (
                    <div
                      key={idx}
                      className="flex flex-col justify-between gap-2 p-3 text-sm sm:flex-row sm:items-start"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{item.requirement}</span>
                          <Badge variant="outline">{item.type}</Badge>
                        </div>
                        {item.evidenceQuote ? (
                          <p className="text-muted-foreground text-xs italic">
                            “{item.evidenceQuote}”
                          </p>
                        ) : null}
                        {item.verificationWarning ? (
                          <p className="text-xs text-amber-700">{item.verificationWarning}</p>
                        ) : null}
                      </div>
                      <Badge
                        className={
                          item.status === "FOUND"
                            ? "bg-success text-success-foreground border-transparent"
                            : item.status === "NOT_FOUND"
                              ? "bg-destructive/10 text-destructive border-transparent"
                              : "bg-accent text-accent-foreground border-transparent"
                        }
                      >
                        {item.status}
                      </Badge>
                    </div>
                  ))}
                </div>

                {analysis.verifyQuestions?.length ? (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      Suggested verification questions
                    </p>
                    <ul className="list-disc space-y-1 pl-5 text-sm">
                      {analysis.verifyQuestions.map((q, idx) => (
                        <li key={idx}>{q}</li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {tasks.length > 0 ? (
        <Card className="hm-glass">
          <CardHeader>
            <CardTitle className="text-base">Recent AI tasks</CardTitle>
          </CardHeader>
          <CardContent className="divide-y text-xs">
            {tasks.map((task) => (
              <div key={task.id} className="flex items-center justify-between py-2">
                <span>
                  {task.type} · attempt {task.attempts}/{task.maxAttempts}
                </span>
                <Badge variant={task.status === "FAILED" ? "destructive" : "secondary"}>
                  {task.status}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
