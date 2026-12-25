"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PageLoader } from "@/components/ui/rise-loader";
import { useConfirm } from "@/components/ui/confirm-dialog";

const STAGES = [
  "APPLIED",
  "UNDER_REVIEW",
  "SHORTLISTED",
  "INTERVIEW",
  "OFFER",
  "HIRED",
  "REJECTED",
  "WITHDRAWN",
];

export default function CandidateDetailPage() {
  const { id } = useParams();
  const router = useRouter();
  const confirm = useConfirm();
  const [candidate, setCandidate] = useState(null);
  const [duplicates, setDuplicates] = useState([]);
  const [activity, setActivity] = useState([]);
  const [noteText, setNoteText] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    const response = await fetch(`/api/candidates/${id}`);
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not load candidate.");
      return;
    }
    setCandidate(json.data.candidate);
    setDuplicates(json.data.duplicates ?? []);
    setActivity(json.data.activity ?? []);
    setTagsText((json.data.candidate.tags ?? []).map((t) => t.tag.name).join(", "));
  }, [id]);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const response = await fetch(`/api/candidates/${id}`);
        const json = await response.json();
        if (!active) return;
        if (!response.ok) {
          setErrorMessage(json.error?.message || "Could not load candidate.");
          return;
        }
        setCandidate(json.data.candidate);
        setDuplicates(json.data.duplicates ?? []);
        setActivity(json.data.activity ?? []);
        setTagsText((json.data.candidate.tags ?? []).map((t) => t.tag.name).join(", "));
      } finally {
        if (active) setLoading(false);
      }
    }
    if (id) init();
    return () => {
      active = false;
    };
  }, [id]);

  async function onMoveStage(applicationId, stage) {
    setErrorMessage("");
    const response = await fetch(`/api/applications/${applicationId}/stage`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not update stage.");
      return;
    }
    await reload();
  }

  async function onAddNote(applicationId) {
    if (!noteText.trim()) return;
    setErrorMessage("");
    const response = await fetch(`/api/applications/${applicationId}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body: noteText.trim(), isInternal: true }),
    });
    if (!response.ok) {
      const json = await response.json();
      setErrorMessage(json.error?.message || "Could not add note.");
      return;
    }
    setNoteText("");
    await reload();
  }

  async function onSaveTags() {
    const tags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const response = await fetch(`/api/candidates/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tags }),
    });
    if (response.ok) await reload();
  }

  async function onMergeDuplicate(duplicateId) {
    const ok = await confirm({
      title: "Merge duplicate candidate?",
      description:
        "This merges the duplicate record into the current candidate profile and removes the duplicate. This action cannot be undone.",
      confirmLabel: "Merge records",
      cancelLabel: "Cancel",
      variant: "default",
    });
    if (!ok) return;
    const response = await fetch(`/api/candidates/${id}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ duplicateId }),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Merge failed.");
      return;
    }
    await reload();
  }

  async function onPrivacyDelete() {
    const ok = await confirm({
      title: "Permanently delete candidate?",
      description:
        "This permanently removes this candidate, all uploaded resumes/documents, extracted text, applications, notes, and consent records. This cannot be undone.",
      confirmLabel: "Delete permanently",
      cancelLabel: "Keep record",
      variant: "destructive",
    });
    if (!ok) return;
    const response = await fetch(`/api/candidates/${id}`, { method: "DELETE" });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Delete failed.");
      return;
    }
    router.push("/candidates");
    router.refresh();
  }

  if (loading) return <PageLoader label="Loading candidate…" />;
  if (!candidate) {
    return (
      <div className="space-y-4">
        <p className="text-destructive text-sm">{errorMessage || "Candidate not found."}</p>
        <Button variant="outline" asChild>
          <Link href="/candidates">Back to candidates</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{candidate.fullName}</h1>
          <p className="text-muted-foreground text-sm">
            {candidate.email} {candidate.phone ? `· ${candidate.phone}` : ""}{" "}
            {candidate.location ? `· ${candidate.location}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" asChild>
            <a href={`/api/candidates/${candidate.id}/export`}>Export JSON</a>
          </Button>
          <Button variant="destructive" size="sm" onClick={onPrivacyDelete}>
            Delete candidate
          </Button>
        </div>
      </div>

      {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

      {duplicates.length > 0 ? (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader>
            <CardTitle className="text-base">Possible duplicates detected</CardTitle>
            <CardDescription>Review carefully before confirming a merge.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {duplicates.map((dup) => (
              <div key={dup.id} className="flex items-center justify-between gap-2 text-sm">
                <span>
                  {dup.fullName} ({dup.email})
                </span>
                <Button size="sm" variant="outline" onClick={() => onMergeDuplicate(dup.id)}>
                  Confirm merge
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Resumes & documents</CardTitle>
              <CardDescription>Preview links expire automatically after 5 minutes.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {candidate.resumes.length === 0 ? (
                <p className="text-muted-foreground text-sm">No resumes uploaded.</p>
              ) : (
                candidate.resumes.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm"
                  >
                    <div>
                      <p className="font-medium">{r.originalFileName}</p>
                      <p className="text-muted-foreground text-xs">
                        {Math.round(r.sizeBytes / 1024)} KB · {r.scanStatus}
                      </p>
                    </div>
                    <Button size="sm" variant="outline" asChild>
                      <a href={r.previewUrl} target="_blank" rel="noreferrer">
                        Preview
                      </a>
                    </Button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Applications & stage history</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {candidate.applications.length === 0 ? (
                <p className="text-muted-foreground text-sm">No applications yet.</p>
              ) : (
                candidate.applications.map((app) => (
                  <div key={app.id} className="space-y-3 rounded-md border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-medium">{app.job.title}</p>
                        <p className="text-muted-foreground text-xs">
                          Applied {new Date(app.appliedAt).toLocaleDateString()}
                        </p>
                      </div>
                      <select
                        aria-label={`Stage for ${app.job.title}`}
                        value={app.stage}
                        onChange={(e) => onMoveStage(app.id, e.target.value)}
                        className="border-input bg-background h-8 rounded-md border px-2 text-xs"
                      >
                        {STAGES.map((stage) => (
                          <option key={stage} value={stage}>
                            {stage}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1 text-xs">
                      <p className="font-medium">History</p>
                      {app.stageHistory.map((h) => (
                        <p key={h.id} className="text-muted-foreground">
                          {h.fromStage ? `${h.fromStage} → ` : ""}
                          <strong>{h.toStage}</strong> · {new Date(h.changedAt).toLocaleString()}
                          {h.changedBy?.email ? ` (${h.changedBy.email})` : ""}
                        </p>
                      ))}
                    </div>

                    <div className="space-y-2 border-t pt-3">
                      <p className="text-xs font-medium">Recruiter notes</p>
                      {app.notes.map((n) => (
                        <div key={n.id} className="bg-muted rounded p-2 text-xs">
                          <p>{n.body}</p>
                          <p className="text-muted-foreground mt-1">
                            {n.author?.email || "team"} · {new Date(n.createdAt).toLocaleString()}
                          </p>
                        </div>
                      ))}
                      <div className="flex gap-2">
                        <Input
                          placeholder="Add internal note..."
                          value={noteText}
                          onChange={(e) => setNoteText(e.target.value)}
                        />
                        <Button size="sm" variant="outline" onClick={() => onAddNote(app.id)}>
                          Add
                        </Button>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Profile & links</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {candidate.profile?.linkedinUrl ? (
                <a
                  href={candidate.profile.linkedinUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block underline"
                >
                  LinkedIn
                </a>
              ) : null}
              {candidate.profile?.githubUrl ? (
                <a
                  href={candidate.profile.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block underline"
                >
                  GitHub
                </a>
              ) : null}
              {candidate.profile?.portfolioUrl ? (
                <a
                  href={candidate.profile.portfolioUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="block underline"
                >
                  Portfolio
                </a>
              ) : null}
              <div className="flex flex-wrap gap-1 pt-2">
                {(candidate.skills ?? []).map((s) => (
                  <Badge key={s.id} variant="secondary">
                    {s.skill.name}
                  </Badge>
                ))}
              </div>
              <div className="space-y-2 border-t pt-3">
                <Input
                  placeholder="Tags (comma-separated)"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                />
                <Button size="sm" variant="outline" onClick={onSaveTags}>
                  Save tags
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Privacy & consent</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <p>
                Retention expires:{" "}
                <strong>
                  {candidate.retentionExpiresAt
                    ? new Date(candidate.retentionExpiresAt).toLocaleDateString()
                    : "Not set"}
                </strong>
              </p>
              {candidate.consents.map((c) => (
                <div key={c.id} className="rounded border p-2">
                  <p className="font-medium">
                    {c.type} ({c.granted ? "Granted" : "Revoked"})
                  </p>
                  <p className="text-muted-foreground">Notice {c.noticeVersion}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Activity timeline</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              {activity.map((event) => (
                <div key={event.id} className="border-b pb-2 last:border-b-0">
                  <p className="font-medium">{event.action}</p>
                  <p className="text-muted-foreground">
                    {event.actor?.email || "public"} · {new Date(event.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
