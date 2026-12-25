"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageLoader } from "@/components/ui/rise-loader";

export default function CandidatesPage() {
  const [candidates, setCandidates] = useState([]);
  const [q, setQ] = useState("");
  const [skill, setSkill] = useState("");
  const [minExp, setMinExp] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadSummary, setUploadSummary] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const fetchCandidates = useCallback(async (filters = {}) => {
    setLoading(true);
    setErrorMessage("");
    try {
      const params = new URLSearchParams();
      if (filters.q) params.set("q", filters.q);
      if (filters.skill) params.set("skill", filters.skill);
      if (filters.minExp) params.set("minExp", filters.minExp);
      const qs = params.toString();
      const response = await fetch(`/api/candidates${qs ? `?${qs}` : ""}`);
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not load candidates.");
        return;
      }
      setCandidates(json.data ?? []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const response = await fetch("/api/candidates");
        const json = await response.json();
        if (!active) return;
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Could not load candidates.");
          return;
        }
        setCandidates(json.data ?? []);
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onFilter(event) {
    event.preventDefault();
    await fetchCandidates({ q, skill, minExp });
  }

  async function onBulkUpload(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fileInput = form.elements.namedItem("files");
    if (!fileInput?.files?.length) return;
    setUploading(true);
    setErrorMessage("");
    setUploadSummary(null);
    try {
      const formData = new FormData();
      for (const file of fileInput.files) {
        formData.append("files", file);
      }
      const response = await fetch("/api/candidates/upload", {
        method: "POST",
        body: formData,
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Upload failed.");
        return;
      }
      setUploadSummary(json.data);
      form?.reset();
      await fetchCandidates({ q, skill, minExp });
    } finally {
      setUploading(false);
    }
  }

  async function onExportCsv() {
    setErrorMessage("");
    const response = await fetch("/api/candidates/export");
    if (!response.ok) {
      const json = await response.json().catch(() => null);
      setErrorMessage(json?.error?.message || "You do not have permission to export CSV.");
      return;
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "hiremind-candidates.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Candidates</h1>
          <p className="text-muted-foreground text-sm">
            Search talent, upload resumes individually or in bulk, and manage privacy compliance.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onExportCsv}>
            Export CSV
          </Button>
          <Button asChild>
            <Link href="/pipeline">Open pipeline</Link>
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Single or bulk resume upload</CardTitle>
          <CardDescription>
            Accepts PDF, DOC, DOCX, and TXT (up to 5 MB each, max 20 files). Includes signature and
            malware checks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={onBulkUpload} className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <Input name="files" type="file" multiple accept=".pdf,.doc,.docx,.txt" required />
            <Button type="submit" disabled={uploading}>
              {uploading ? "Uploading..." : "Upload resumes"}
            </Button>
          </form>
          {uploadSummary ? (
            <div className="space-y-2 rounded-md border p-3 text-xs">
              <p className="font-medium">
                Uploaded {uploadSummary.uploadedCount} file(s), {uploadSummary.failedCount} failed.
              </p>
              <ul className="space-y-1">
                {uploadSummary.results.map((r, idx) => (
                  <li key={idx} className={r.ok ? "text-emerald-700 dark:text-emerald-400" : "text-destructive"}>
                    {r.fileName}: {r.ok ? `Uploaded (${r.scanStatus})` : r.error}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Search & filter</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onFilter} className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1">
              <Label htmlFor="cand-q" className="sr-only">
                Name or email
              </Label>
              <Input
                id="cand-q"
                placeholder="Name, email, or location"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cand-skill" className="sr-only">
                Skill
              </Label>
              <Input
                id="cand-skill"
                placeholder="Skill (e.g., node-js)"
                value={skill}
                onChange={(e) => setSkill(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cand-exp" className="sr-only">
                Min experience
              </Label>
              <Input
                id="cand-exp"
                type="number"
                min="0"
                placeholder="Min years exp"
                value={minExp}
                onChange={(e) => setMinExp(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline">
              Apply filters
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Candidate records</CardTitle>
          <CardDescription>{candidates.length} candidate(s)</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <PageLoader label="Loading candidates…" />
          ) : errorMessage ? (
            <p className="text-destructive text-sm">{errorMessage}</p>
          ) : candidates.length === 0 ? (
            <p className="text-muted-foreground text-sm">No candidates yet.</p>
          ) : (
            <div className="divide-y">
              {candidates.map((c) => (
                <div
                  key={c.id}
                  className="flex flex-col justify-between gap-3 py-4 sm:flex-row sm:items-center"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link href={`/candidates/${c.id}`} className="font-medium hover:underline">
                        {c.fullName}
                      </Link>
                      {c.totalExperienceYears != null ? (
                        <Badge variant="outline">{c.totalExperienceYears} yrs</Badge>
                      ) : null}
                      {c.tags?.map((t) => (
                        <Badge key={t.tag.id} variant="secondary">
                          {t.tag.name}
                        </Badge>
                      ))}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {c.email} {c.location ? `· ${c.location}` : ""} ·{" "}
                      {c.applications?.length ?? 0} application(s)
                    </p>
                  </div>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/candidates/${c.id}`}>View profile</Link>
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
