"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const EMPLOYMENT_OPTIONS = [
  { value: "FULL_TIME", label: "Full-time" },
  { value: "PART_TIME", label: "Part-time" },
  { value: "CONTRACT", label: "Contract" },
  { value: "INTERNSHIP", label: "Internship" },
  { value: "TEMPORARY", label: "Temporary" },
];

const WORK_MODE_OPTIONS = [
  { value: "ONSITE", label: "On-site" },
  { value: "HYBRID", label: "Hybrid" },
  { value: "REMOTE", label: "Remote" },
];

function splitLines(text) {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

function splitCommaList(text) {
  return String(text ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatDateInput(value) {
  if (!value) return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

export function JobForm({ initialJob = null }) {
  const router = useRouter();
  const isEdit = Boolean(initialJob?.id);

  const [departments, setDepartments] = useState([]);
  const [newDepartmentName, setNewDepartmentName] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [aiMeta, setAiMeta] = useState(null);

  const [title, setTitle] = useState(initialJob?.title ?? "");
  const [departmentId, setDepartmentId] = useState(initialJob?.departmentId ?? "");
  const [employmentType, setEmploymentType] = useState(initialJob?.employmentType ?? "FULL_TIME");
  const [experienceMinYears, setExperienceMinYears] = useState(
    initialJob?.experienceMinYears ?? "",
  );
  const [experienceMaxYears, setExperienceMaxYears] = useState(
    initialJob?.experienceMaxYears ?? "",
  );
  const [salaryMin, setSalaryMin] = useState(initialJob?.salaryMin ?? "");
  const [salaryMax, setSalaryMax] = useState(initialJob?.salaryMax ?? "");
  const [salaryCurrency, setSalaryCurrency] = useState(initialJob?.salaryCurrency ?? "USD");
  const [description, setDescription] = useState(initialJob?.description ?? "");
  const [responsibilitiesText, setResponsibilitiesText] = useState(
    (initialJob?.responsibilities ?? []).join("\n"),
  );
  const [education, setEducation] = useState(initialJob?.education ?? "");
  const [interviewTopicsText, setInterviewTopicsText] = useState(
    (initialJob?.interviewTopics ?? []).join("\n"),
  );
  const [requiredSkillsText, setRequiredSkillsText] = useState(
    (initialJob?.requirements ?? [])
      .filter((r) => r.type === "REQUIRED")
      .map((r) => r.skill.name)
      .join(", "),
  );
  const [preferredSkillsText, setPreferredSkillsText] = useState(
    (initialJob?.requirements ?? [])
      .filter((r) => r.type === "PREFERRED")
      .map((r) => r.skill.name)
      .join(", "),
  );
  const [locations, setLocations] = useState(
    initialJob?.locations?.length
      ? initialJob.locations.map((loc) => ({
          label: loc.label ?? "",
          city: loc.city ?? "",
          country: loc.country ?? "",
          workMode: loc.workMode ?? "ONSITE",
        }))
      : [{ label: "", city: "", country: "", workMode: "HYBRID" }],
  );
  const [openings, setOpenings] = useState(initialJob?.openings ?? 1);
  const [deadline, setDeadline] = useState(formatDateInput(initialJob?.deadline));
  const [changeNote, setChangeNote] = useState("");
  const [aiGenerated, setAiGenerated] = useState(Boolean(initialJob?.aiGenerated));
  const [confirmAiReview, setConfirmAiReview] = useState(Boolean(initialJob?.aiReviewedAt));
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  useEffect(() => {
    let active = true;
    async function loadDepartments() {
      const response = await fetch("/api/departments");
      if (!response.ok) return;
      const json = await response.json();
      if (active) setDepartments(json.data.departments ?? []);
    }
    loadDepartments();
    return () => {
      active = false;
    };
  }, []);

  async function onCreateDepartment() {
    const trimmed = newDepartmentName.trim();
    if (trimmed.length < 2) return;
    setErrorMessage("");
    const response = await fetch("/api/departments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: trimmed }),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not create department.");
      return;
    }
    const created = json.data.department;
    setDepartments((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
    setDepartmentId(created.id);
    setNewDepartmentName("");
  }

  async function onGenerateDraft() {
    if (aiPrompt.trim().length < 5) {
      setErrorMessage("Enter a short role prompt (e.g., Senior Backend Engineer with Node.js).");
      return;
    }
    setErrorMessage("");
    setSuccessMessage("");
    setGenerating(true);
    try {
      const selectedDept = departments.find((d) => d.id === departmentId)?.name;
      const firstLocation = locations[0]?.label?.trim();
      const response = await fetch("/api/ai/generate-job", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: aiPrompt.trim(),
          departmentName: selectedDept || "",
          location: firstLocation || "",
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not generate AI draft.");
        return;
      }
      const draft = json.data.draft;
      setTitle(draft.title ?? "");
      setEmploymentType(draft.employmentType ?? "FULL_TIME");
      setExperienceMinYears(draft.experienceMinYears ?? "");
      setExperienceMaxYears(draft.experienceMaxYears ?? "");
      setEducation(draft.education ?? "");
      setDescription(draft.description ?? "");
      setResponsibilitiesText((draft.responsibilities ?? []).join("\n"));
      setRequiredSkillsText((draft.requiredSkills ?? []).join(", "));
      setPreferredSkillsText((draft.preferredSkills ?? []).join(", "));
      setInterviewTopicsText((draft.interviewTopics ?? []).join("\n"));
      setAiGenerated(true);
      setConfirmAiReview(false);
      setAiMeta(json.data.meta ?? null);
      setSuccessMessage("AI draft ready. Review and edit every field before publishing.");
    } finally {
      setGenerating(false);
    }
  }

  function updateLocation(index, field, value) {
    setLocations((prev) =>
      prev.map((loc, idx) => (idx === index ? { ...loc, [field]: value } : loc)),
    );
  }

  async function submitJob(targetStatus) {
    setErrorMessage("");
    setSuccessMessage("");

    if (targetStatus === "PUBLISHED" && aiGenerated && !initialJob?.aiReviewedAt && !confirmAiReview) {
      setErrorMessage("Confirm that you reviewed and edited the AI-generated draft before publishing.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        title,
        departmentId: departmentId || null,
        employmentType,
        experienceMinYears: experienceMinYears === "" ? null : Number(experienceMinYears),
        experienceMaxYears: experienceMaxYears === "" ? null : Number(experienceMaxYears),
        salaryMin: salaryMin === "" ? null : Number(salaryMin),
        salaryMax: salaryMax === "" ? null : Number(salaryMax),
        salaryCurrency: salaryCurrency.toUpperCase() || "USD",
        description,
        responsibilities: splitLines(responsibilitiesText),
        education: education || null,
        interviewTopics: splitLines(interviewTopicsText),
        requiredSkills: splitCommaList(requiredSkillsText),
        preferredSkills: splitCommaList(preferredSkillsText),
        locations: locations.filter((loc) => loc.label.trim().length > 0),
        openings: Number(openings) || 1,
        deadline: deadline || null,
        status: targetStatus,
        confirmAiReview,
        changeNote: changeNote.trim() || undefined,
        ...(isEdit ? {} : { aiGenerated }),
      };

      const response = await fetch(isEdit ? `/api/jobs/${initialJob.id}` : "/api/jobs", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not save job.");
        return;
      }

      if (!isEdit) {
        router.push(`/jobs/${json.data.job.id}`);
        router.refresh();
        return;
      }

      setSuccessMessage(
        targetStatus === "PUBLISHED"
          ? "Job published successfully."
          : targetStatus === "CLOSED"
            ? "Job closed."
            : "Job saved.",
      );
      setChangeNote("");
      router.refresh();
      window.location.reload();
    } finally {
      setSaving(false);
    }
  }

  const needsAiReview = aiGenerated && !initialJob?.aiReviewedAt && !confirmAiReview;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Generate draft with AI</CardTitle>
            {aiGenerated ? (
              <Badge variant={confirmAiReview || initialJob?.aiReviewedAt ? "secondary" : "destructive"}>
                {confirmAiReview || initialJob?.aiReviewedAt
                  ? "AI draft reviewed"
                  : "AI draft — review required"}
              </Badge>
            ) : null}
          </div>
          <CardDescription>
            Turn a short prompt into an editable draft (title, description, responsibilities,
            skills, and interview topics). AI output is never published without review.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="Short job prompt"
              placeholder="e.g., Senior Node.js Backend Engineer for a fintech team in Bengaluru"
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value)}
            />
            <Button type="button" onClick={onGenerateDraft} disabled={generating}>
              {generating ? "Generating..." : "Generate draft"}
            </Button>
          </div>
          {aiMeta ? (
            <p className="text-muted-foreground text-xs">
              Prompt {aiMeta.promptKey} v{aiMeta.promptVersion} · {aiMeta.model} ·{" "}
              {aiMeta.usage?.totalTokens ?? 0} tokens (~${aiMeta.usage?.estimatedCostUsd ?? 0})
            </p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{isEdit ? "Edit job vacancy" : "Job details"}</CardTitle>
          <CardDescription>
            {isEdit
              ? `Version ${initialJob.currentVersion} · Status: ${initialJob.status}`
              : "Save as a draft first or publish once reviewed."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="job-title">Job title</Label>
              <Input id="job-title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label htmlFor="department">Department</Label>
              <select
                id="department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                <option value="">No department</option>
                {departments.map((dept) => (
                  <option key={dept.id} value={dept.id}>
                    {dept.name}
                  </option>
                ))}
              </select>
              <div className="flex gap-2">
                <Input
                  placeholder="New department name"
                  value={newDepartmentName}
                  onChange={(e) => setNewDepartmentName(e.target.value)}
                />
                <Button type="button" variant="outline" size="sm" onClick={onCreateDepartment}>
                  Add
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="employment-type">Employment type</Label>
              <select
                id="employment-type"
                value={employmentType}
                onChange={(e) => setEmploymentType(e.target.value)}
                className="border-input bg-background h-9 w-full rounded-md border px-3 text-sm"
              >
                {EMPLOYMENT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="exp-min">Experience min (years)</Label>
              <Input
                id="exp-min"
                type="number"
                min="0"
                value={experienceMinYears}
                onChange={(e) => setExperienceMinYears(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="exp-max">Experience max (years)</Label>
              <Input
                id="exp-max"
                type="number"
                min="0"
                value={experienceMaxYears}
                onChange={(e) => setExperienceMaxYears(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="salary-min">Salary min</Label>
              <Input
                id="salary-min"
                type="number"
                min="0"
                value={salaryMin}
                onChange={(e) => setSalaryMin(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-2">
                <Label htmlFor="salary-max">Salary max</Label>
                <Input
                  id="salary-max"
                  type="number"
                  min="0"
                  value={salaryMax}
                  onChange={(e) => setSalaryMax(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="salary-currency">Currency</Label>
                <Input
                  id="salary-currency"
                  maxLength={3}
                  value={salaryCurrency}
                  onChange={(e) => setSalaryCurrency(e.target.value.toUpperCase())}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="openings">Openings</Label>
              <Input
                id="openings"
                type="number"
                min="1"
                value={openings}
                onChange={(e) => setOpenings(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="deadline">Application deadline</Label>
              <Input
                id="deadline"
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="education">Education</Label>
              <Input
                id="education"
                placeholder="e.g., Bachelor's in Computer Science or equivalent experience"
                value={education}
                onChange={(e) => setEducation(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>Locations</Label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setLocations((prev) => [
                    ...prev,
                    { label: "", city: "", country: "", workMode: "ONSITE" },
                  ])
                }
              >
                Add location
              </Button>
            </div>
            {locations.map((loc, idx) => (
              <div key={idx} className="grid gap-2 sm:grid-cols-4">
                <Input
                  placeholder="Label (e.g., Bengaluru)"
                  value={loc.label}
                  onChange={(e) => updateLocation(idx, "label", e.target.value)}
                />
                <Input
                  placeholder="City"
                  value={loc.city}
                  onChange={(e) => updateLocation(idx, "city", e.target.value)}
                />
                <Input
                  placeholder="Country"
                  value={loc.country}
                  onChange={(e) => updateLocation(idx, "country", e.target.value)}
                />
                <div className="flex gap-2">
                  <select
                    aria-label="Work mode"
                    value={loc.workMode}
                    onChange={(e) => updateLocation(idx, "workMode", e.target.value)}
                    className="border-input bg-background h-9 flex-1 rounded-md border px-2 text-sm"
                  >
                    {WORK_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {locations.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setLocations((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      Remove
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="required-skills">Required skills (comma-separated)</Label>
              <Input
                id="required-skills"
                placeholder="Node.js, PostgreSQL, REST APIs"
                value={requiredSkillsText}
                onChange={(e) => setRequiredSkillsText(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="preferred-skills">Preferred skills (comma-separated)</Label>
              <Input
                id="preferred-skills"
                placeholder="Redis, Docker, AWS"
                value={preferredSkillsText}
                onChange={(e) => setPreferredSkillsText(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="description">Description</Label>
            <textarea
              id="description"
              rows={6}
              className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="responsibilities">Responsibilities (one per line)</Label>
              <textarea
                id="responsibilities"
                rows={5}
                className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={responsibilitiesText}
                onChange={(e) => setResponsibilitiesText(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="interview-topics">Interview topics (one per line)</Label>
              <textarea
                id="interview-topics"
                rows={5}
                className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                value={interviewTopicsText}
                onChange={(e) => setInterviewTopicsText(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="change-note">Version note (optional)</Label>
            <Input
              id="change-note"
              placeholder="Summary of changes for version history"
              value={changeNote}
              onChange={(e) => setChangeNote(e.target.value)}
            />
          </div>

          {aiGenerated && !initialJob?.aiReviewedAt ? (
            <label className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-100">
              <input
                type="checkbox"
                checked={confirmAiReview}
                onChange={(e) => setConfirmAiReview(e.target.checked)}
                className="mt-1"
              />
              <span>
                I have reviewed and edited this AI-generated job draft and confirm it is accurate
                and ready to publish.
              </span>
            </label>
          ) : null}

          {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
          {successMessage ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => submitJob(isEdit && initialJob.status === "CLOSED" ? "CLOSED" : "DRAFT")}
            >
              {saving ? "Saving..." : "Save as draft"}
            </Button>
            <Button
              type="button"
              disabled={saving || needsAiReview}
              onClick={() => submitJob("PUBLISHED")}
            >
              {isEdit && initialJob.status === "PUBLISHED" ? "Update published job" : "Publish job"}
            </Button>
            {isEdit && initialJob.status === "PUBLISHED" ? (
              <Button
                type="button"
                variant="destructive"
                disabled={saving}
                onClick={() => submitJob("CLOSED")}
              >
                Close job
              </Button>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
