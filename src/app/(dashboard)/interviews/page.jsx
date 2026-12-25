"use client";

import { useCallback, useEffect, useState } from "react";
import { Calendar, Sparkles, Video, MessageSquarePlus, RefreshCw, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageLoader } from "@/components/ui/rise-loader";
import { useConfirm } from "@/components/ui/confirm-dialog";

const TIMEZONES = ["UTC", "Asia/Kolkata", "America/New_York", "America/Los_Angeles", "Europe/London", "Europe/Berlin"];

const STATUS_BADGE = {
  SCHEDULED: "bg-accent text-accent-foreground border-transparent",
  RESCHEDULED: "bg-amber-100 text-amber-900 border-transparent",
  COMPLETED: "bg-success text-success-foreground border-transparent",
  CANCELLED: "bg-secondary text-muted-foreground border-transparent",
};

export default function InterviewsPage() {
  const confirm = useConfirm();
  const [interviews, setInterviews] = useState([]);
  const [applications, setApplications] = useState([]);
  const [members, setMembers] = useState([]);
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  // Schedule form state
  const [applicationId, setApplicationId] = useState("");
  const [interviewerUserId, setInterviewerUserId] = useState("");
  const [title, setTitle] = useState("Technical Interview");
  const [startLocal, setStartLocal] = useState("");
  const [endLocal, setEndLocal] = useState("");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [meetingProvider, setMeetingProvider] = useState("google_meet");
  const [scheduling, setScheduling] = useState(false);

  // AI Question Guide state (Module F)
  const [selectedJobId, setSelectedJobId] = useState("");
  const [focusTopics, setFocusTopics] = useState("React, JavaScript, Next.js, performance, problem-solving");
  const [questions, setQuestions] = useState([]);
  const [scorecards, setScorecards] = useState([]);
  const [generatingQuestions, setGeneratingQuestions] = useState(false);

  // Feedback form state
  const [feedbackInterviewId, setFeedbackInterviewId] = useState("");
  const [feedbackNotes, setFeedbackNotes] = useState("");
  const [feedbackRecommendation, setFeedbackRecommendation] = useState("YES");
  const [ratingProblemSolving, setRatingProblemSolving] = useState(4);
  const [ratingTechnical, setRatingTechnical] = useState(4);
  const [ratingCommunication, setRatingCommunication] = useState(4);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const loadData = useCallback(async () => {
    setErrorMessage("");
    const res = await fetch("/api/interviews");
    const json = await res.json();
    if (!res.ok) {
      setErrorMessage(json.error?.message || "Could not load interviews.");
      setLoading(false);
      return;
    }
    setInterviews(json.data.interviews ?? []);
    const apps = json.data.applications ?? [];
    setApplications(apps);
    setMembers(json.data.members ?? []);
    const jobList = json.data.jobs ?? [];
    setJobs(jobList);
    setApplicationId((prev) => prev || apps[0]?.id || "");
    setSelectedJobId((prev) => prev || jobList[0]?.id || "");
    setLoading(false);
  }, []);

  const loadQuestions = useCallback(async (jobId) => {
    if (!jobId) return;
    const res = await fetch(`/api/ai/interview-questions?jobId=${encodeURIComponent(jobId)}`);
    if (!res.ok) return;
    const json = await res.json();
    setQuestions(json.data.questions ?? []);
    setScorecards(json.data.scorecards ?? []);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const res = await fetch("/api/interviews");
      const json = await res.json();
      if (!active) return;
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Could not load interviews.");
        setLoading(false);
        return;
      }
      setInterviews(json.data.interviews ?? []);
      const apps = json.data.applications ?? [];
      setApplications(apps);
      setMembers(json.data.members ?? []);
      const jobList = json.data.jobs ?? [];
      setJobs(jobList);
      setApplicationId((prev) => prev || apps[0]?.id || "");
      setSelectedJobId((prev) => prev || jobList[0]?.id || "");
      const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (detected && TIMEZONES.includes(detected)) {
        setTimezone(detected);
      }
      setLoading(false);
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!selectedJobId) return;
    let active = true;
    async function fetchQuestions() {
      const res = await fetch(`/api/ai/interview-questions?jobId=${encodeURIComponent(selectedJobId)}`);
      if (!res.ok || !active) return;
      const json = await res.json();
      if (!active) return;
      setQuestions(json.data.questions ?? []);
      setScorecards(json.data.scorecards ?? []);
    }
    fetchQuestions();
    return () => {
      active = false;
    };
  }, [selectedJobId]);

  async function onSchedule(event) {
    event.preventDefault();
    if (!applicationId || !startLocal || !endLocal) return;
    setScheduling(true);
    setMessage("");
    setErrorMessage("");
    try {
      const res = await fetch("/api/interviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationId,
          interviewerUserId: interviewerUserId || null,
          title,
          scheduledStart: new Date(startLocal).toISOString(),
          scheduledEnd: new Date(endLocal).toISOString(),
          timezone,
          meetingProvider,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Failed to schedule interview.");
        return;
      }
      setMessage("Interview scheduled with calendar ID and deduplicated notification.");
      await loadData();
    } finally {
      setScheduling(false);
    }
  }

  async function onCancelInterview(id) {
    const ok = await confirm({
      title: "Cancel this interview?",
      description:
        "The interview will be marked cancelled and the scheduled slot will be freed up.",
      confirmLabel: "Cancel interview",
      cancelLabel: "Keep scheduled",
      variant: "destructive",
    });
    if (!ok) return;
    setErrorMessage("");
    setMessage("");
    const res = await fetch(`/api/interviews/${id}`, { method: "DELETE" });
    const json = await res.json();
    if (!res.ok) {
      setErrorMessage(json.error?.message || "Could not cancel interview.");
      return;
    }
    setMessage("Interview cancelled.");
    await loadData();
  }

  async function onReschedulePlusOneDay(iv) {
    setErrorMessage("");
    setMessage("");
    const nextStart = new Date(new Date(iv.scheduledStart).getTime() + 24 * 60 * 60 * 1000);
    const nextEnd = new Date(new Date(iv.scheduledEnd).getTime() + 24 * 60 * 60 * 1000);
    const res = await fetch(`/api/interviews/${iv.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scheduledStart: nextStart.toISOString(),
        scheduledEnd: nextEnd.toISOString(),
        timezone: iv.timezone,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      setErrorMessage(json.error?.message || "Could not reschedule interview.");
      return;
    }
    setMessage("Interview rescheduled (+1 day) without duplicate notifications.");
    await loadData();
  }

  async function onGenerateQuestions(event) {
    event.preventDefault();
    if (!selectedJobId) return;
    setGeneratingQuestions(true);
    setErrorMessage("");
    setMessage("");
    try {
      const topics = focusTopics
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const res = await fetch("/api/ai/interview-questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: selectedJobId, focusTopics: topics, saveScorecard: true }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Failed to generate interview questions.");
        return;
      }
      setMessage(`Generated ${json.data.questions.length} structured questions and updated scorecard.`);
      await loadQuestions(selectedJobId);
    } finally {
      setGeneratingQuestions(false);
    }
  }

  async function onSubmitFeedback(event) {
    event.preventDefault();
    if (!feedbackInterviewId || !feedbackNotes.trim()) return;
    setSubmittingFeedback(true);
    setErrorMessage("");
    setMessage("");
    try {
      const res = await fetch(`/api/interviews/${feedbackInterviewId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scorecardId: scorecards[0]?.id || null,
          notes: feedbackNotes,
          recommendation: feedbackRecommendation,
          generateAiSummary: true,
          ratings: [
            { criterionKey: "technical", label: "Technical depth", score: Number(ratingTechnical), maxScore: 5 },
            { criterionKey: "problem_solving", label: "Problem solving", score: Number(ratingProblemSolving), maxScore: 5 },
            { criterionKey: "communication", label: "Communication", score: Number(ratingCommunication), maxScore: 5 },
          ],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error?.message || "Failed to submit feedback.");
        return;
      }
      setMessage("Scorecard feedback saved and interview marked completed.");
      setFeedbackInterviewId("");
      setFeedbackNotes("");
      await loadData();
    } finally {
      setSubmittingFeedback(false);
    }
  }

  const groupedQuestions = questions.reduce((acc, q) => {
    acc[q.topic] = acc[q.topic] || [];
    acc[q.topic].push(q);
    return acc;
  }, {});

  if (loading) {
    return <PageLoader label="Loading interviews…" />;
  }

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <Badge className="bg-accent text-accent-foreground border-transparent">
          Modules F & H · Interviews
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight">Interviews & AI Prep</h1>
        <p className="text-muted-foreground text-sm">
          Timezone-safe scheduling, idempotent invites, structured scorecards, and AI question guides.
        </p>
      </header>

      {errorMessage ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      ) : null}
      {message ? (
        <div className="bg-success text-success-foreground rounded-lg px-4 py-3 text-sm">
          {message}
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Schedule interview form */}
        <Card className="hm-glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Calendar className="size-4 text-primary" />
              Schedule interview
            </CardTitle>
            <CardDescription>Creates a unique calendar event ID and meeting link</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSchedule} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="iv-app">Application</Label>
                <select
                  id="iv-app"
                  value={applicationId}
                  onChange={(e) => setApplicationId(e.target.value)}
                  className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                  required
                >
                  <option value="">Select an application</option>
                  {applications.map((app) => (
                    <option key={app.id} value={app.id}>
                      {app.candidate.fullName} — {app.job.title} ({app.stage})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="iv-title">Title</Label>
                  <Input
                    id="iv-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="iv-interviewer">Interviewer</Label>
                  <select
                    id="iv-interviewer"
                    value={interviewerUserId}
                    onChange={(e) => setInterviewerUserId(e.target.value)}
                    className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name || m.email} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="iv-start">Start time</Label>
                  <Input
                    id="iv-start"
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="iv-end">End time</Label>
                  <Input
                    id="iv-end"
                    type="datetime-local"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="iv-tz">Timezone</Label>
                  <select
                    id="iv-tz"
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="iv-provider">Meeting provider</Label>
                  <select
                    id="iv-provider"
                    value={meetingProvider}
                    onChange={(e) => setMeetingProvider(e.target.value)}
                    className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                  >
                    <option value="google_meet">Google Meet</option>
                    <option value="zoom">Zoom</option>
                  </select>
                </div>
              </div>

              <Button type="submit" disabled={scheduling || !applicationId} className="w-full">
                {scheduling ? "Scheduling..." : "Schedule interview"}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* AI Question Generator (Module F) */}
        <Card className="hm-glass">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <Sparkles className="size-4 text-primary" />
              AI Interview Guide
            </CardTitle>
            <CardDescription>
              Technical, behavioural & follow-up questions grouped by topic + editable scorecard
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={onGenerateQuestions} className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-job">Job role</Label>
                <select
                  id="q-job"
                  value={selectedJobId}
                  onChange={(e) => setSelectedJobId(e.target.value)}
                  className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="">Select a job</option>
                  {jobs.map((job) => (
                    <option key={job.id} value={job.id}>
                      {job.title} ({job.status})
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-topics">Focus topics (comma-separated)</Label>
                <Input
                  id="q-topics"
                  value={focusTopics}
                  onChange={(e) => setFocusTopics(e.target.value)}
                />
              </div>
              <Button
                type="submit"
                variant="outline"
                disabled={generatingQuestions || !selectedJobId}
                className="w-full"
              >
                {generatingQuestions ? "Generating guide..." : "Generate questions & scorecard"}
              </Button>
            </form>

            {Object.keys(groupedQuestions).length > 0 ? (
              <div className="max-h-60 space-y-3 overflow-y-auto pr-1">
                {Object.entries(groupedQuestions).map(([topic, items]) => (
                  <div key={topic} className="bg-secondary/60 rounded-lg p-3 space-y-1.5">
                    <p className="text-xs font-semibold uppercase tracking-wide text-primary">
                      {topic}
                    </p>
                    {items.map((item) => (
                      <div key={item.id} className="text-xs leading-snug">
                        <Badge variant="outline" className="mr-1.5 text-[10px]">
                          {item.category}
                        </Badge>
                        {item.question}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted-foreground text-xs">
                Select a job and generate structured interview questions.
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Scheduled interviews list */}
      <Card className="hm-glass">
        <CardHeader>
          <CardTitle className="text-lg">Scheduled interviews ({interviews.length})</CardTitle>
          <CardDescription>
            Reschedule across timezones, cancel, or record scorecard feedback
          </CardDescription>
        </CardHeader>
        <CardContent>
          {interviews.length === 0 ? (
            <p className="text-muted-foreground text-sm">No interviews scheduled yet.</p>
          ) : (
            <div className="divide-y">
              {interviews.map((iv) => (
                <div key={iv.id} className="space-y-3 py-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{iv.title}</span>
                        <Badge className={STATUS_BADGE[iv.status] || ""}>{iv.status}</Badge>
                      </div>
                      <p className="text-muted-foreground text-sm">
                        {iv.candidate?.fullName} · {iv.job?.title}
                        {iv.interviewer?.user?.name
                          ? ` · Interviewer: ${iv.interviewer.user.name}`
                          : ""}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {new Date(iv.scheduledStart).toLocaleString()} ({iv.timezone})
                        {iv.meetingUrl ? (
                          <>
                            {" · "}
                            <a
                              href={iv.meetingUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-primary underline"
                            >
                              <Video className="size-3" />
                              Join meeting
                            </a>
                          </>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {iv.status !== "CANCELLED" ? (
                        <>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onReschedulePlusOneDay(iv)}
                          >
                            <RefreshCw className="mr-1.5 size-3.5" />
                            +1 day
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setFeedbackInterviewId(iv.id)}
                          >
                            <MessageSquarePlus className="mr-1.5 size-3.5" />
                            Feedback
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => onCancelInterview(iv.id)}
                          >
                            <XCircle className="mr-1.5 size-3.5" />
                            Cancel
                          </Button>
                        </>
                      ) : null}
                    </div>
                  </div>

                  {iv.feedbacks?.length > 0 ? (
                    <div className="bg-secondary/60 space-y-2 rounded-lg p-3 text-xs">
                      {iv.feedbacks.map((fb) => (
                        <div key={fb.id} className="space-y-1">
                          <div className="flex items-center justify-between font-medium">
                            <span>
                              Feedback by {fb.author?.name || fb.author?.email || "Interviewer"}
                            </span>
                            {fb.recommendation ? (
                              <Badge variant="outline">{fb.recommendation}</Badge>
                            ) : null}
                          </div>
                          <p className="text-muted-foreground">{fb.notes}</p>
                          {fb.aiSummary ? (
                            <p className="bg-accent/60 text-accent-foreground rounded p-2 whitespace-pre-line">
                              AI Summary: {fb.aiSummary}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Inline feedback modal/panel */}
      {feedbackInterviewId ? (
        <Card className="hm-glass border-primary/40">
          <CardHeader>
            <CardTitle className="text-lg">Submit interview scorecard feedback</CardTitle>
            <CardDescription>
              Ratings are stored with your written notes and optionally summarized by AI
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={onSubmitFeedback} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Technical depth (1–5)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={ratingTechnical}
                    onChange={(e) => setRatingTechnical(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Problem solving (1–5)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={ratingProblemSolving}
                    onChange={(e) => setRatingProblemSolving(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Communication (1–5)</Label>
                  <Input
                    type="number"
                    min={1}
                    max={5}
                    value={ratingCommunication}
                    onChange={(e) => setRatingCommunication(e.target.value)}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label>Recommendation</Label>
                <select
                  value={feedbackRecommendation}
                  onChange={(e) => setFeedbackRecommendation(e.target.value)}
                  className="border-input bg-card h-9 w-full rounded-md border px-3 text-sm"
                >
                  <option value="STRONG_YES">Strong yes</option>
                  <option value="YES">Yes</option>
                  <option value="NEUTRAL">Neutral</option>
                  <option value="NO">No</option>
                  <option value="STRONG_NO">Strong no</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Interviewer notes</Label>
                <textarea
                  rows={4}
                  value={feedbackNotes}
                  onChange={(e) => setFeedbackNotes(e.target.value)}
                  className="border-input bg-card w-full rounded-md border p-3 text-sm"
                  placeholder="Write concrete observations tied to the job requirements..."
                  required
                />
              </div>
              <div className="flex gap-2">
                <Button type="submit" disabled={submittingFeedback}>
                  {submittingFeedback ? "Saving..." : "Submit feedback"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => setFeedbackInterviewId("")}
                >
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
