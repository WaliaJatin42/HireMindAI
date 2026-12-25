"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ApplicationForm({ orgSlug, jobSlug, jobTitle, consentText }) {
  const [submitting, setSubmitting] = useState(false);
  const [submittedMessage, setSubmittedMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  async function onSubmit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    setErrorMessage("");
    setSubmittedMessage("");
    setSubmitting(true);
    try {
      const formData = new FormData(form);
      const response = await fetch(
        `/api/public/careers/${encodeURIComponent(orgSlug)}/${encodeURIComponent(jobSlug)}/apply`,
        {
          method: "POST",
          body: formData,
        },
      );
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not submit your application.");
        return;
      }
      setSubmittedMessage(json.data.message);
      form?.reset();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card id="apply">
      <CardHeader>
        <CardTitle>Apply for {jobTitle}</CardTitle>
        <CardDescription>
          Upload a PDF, DOC, DOCX, or TXT resume (max 5 MB). We will email you a private status
          tracking link.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {submittedMessage ? (
          <div className="rounded-md border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
            {submittedMessage}
          </div>
        ) : (
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="apply-name">Full name</Label>
                <Input id="apply-name" name="fullName" required placeholder="Alex Rivera" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-email">Email</Label>
                <Input id="apply-email" name="email" type="email" required placeholder="alex@email.com" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-phone">Phone (optional)</Label>
                <Input id="apply-phone" name="phone" placeholder="+91 98765 43210" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-location">Location (optional)</Label>
                <Input id="apply-location" name="location" placeholder="Bengaluru, India" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-exp">Years of experience</Label>
                <Input id="apply-exp" name="totalExperienceYears" type="number" min="0" step="0.5" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-resume">Resume (PDF/DOC/DOCX/TXT, max 5 MB)</Label>
                <Input
                  id="apply-resume"
                  name="resume"
                  type="file"
                  accept=".pdf,.doc,.docx,.txt"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-linkedin">LinkedIn URL (optional)</Label>
                <Input id="apply-linkedin" name="linkedinUrl" type="url" placeholder="https://linkedin.com/in/..." />
              </div>
              <div className="space-y-2">
                <Label htmlFor="apply-github">GitHub / Portfolio URL (optional)</Label>
                <Input id="apply-github" name="githubUrl" type="url" placeholder="https://github.com/..." />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="apply-cover">Cover note (optional)</Label>
              <textarea
                id="apply-cover"
                name="coverNote"
                rows={3}
                className="border-input placeholder:text-muted-foreground w-full rounded-md border bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                placeholder="Tell us briefly why you're a great fit..."
              />
            </div>

            <label className="flex items-start gap-2 rounded-md border p-3 text-xs leading-relaxed">
              <input type="checkbox" name="consent" required className="mt-0.5" />
              <span>{consentText}</span>
            </label>

            {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

            <Button type="submit" disabled={submitting}>
              {submitting ? "Submitting..." : "Submit application"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
