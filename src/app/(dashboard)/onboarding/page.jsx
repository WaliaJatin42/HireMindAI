"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createOrganizationSchema } from "@/features/organizations/schemas/org-schemas";

function slugify(name) {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

export default function OnboardingPage() {
  const router = useRouter();
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(createOrganizationSchema),
    defaultValues: { name: "", slug: "", domain: "" },
  });

  async function onSubmit(values) {
    setErrorMessage("");
    setSubmitting(true);
    try {
      const response = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not create organization.");
        return;
      }
      if (json.data?.mfaSetupRequired) {
        router.push("/settings/security?required=1");
      } else {
        router.push("/settings/team");
      }
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg">
      <Card>
        <CardHeader>
          <CardTitle>Create your organization</CardTitle>
          <CardDescription>
            You will automatically become the <strong>Owner</strong>. Your company’s data stays
            isolated from every other organization.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Company name</Label>
              <Input
                id="name"
                placeholder="Acme Recruiting"
                {...form.register("name", {
                  onChange: (event) => {
                    if (!form.formState.dirtyFields.slug) {
                      form.setValue("slug", slugify(event.target.value), { shouldValidate: false });
                    }
                  },
                })}
              />
              {form.formState.errors.name ? (
                <p className="text-destructive text-xs">{form.formState.errors.name.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="slug">Workspace slug</Label>
              <Input id="slug" placeholder="acme-recruiting" {...form.register("slug")} />
              {form.formState.errors.slug ? (
                <p className="text-destructive text-xs">{form.formState.errors.slug.message}</p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="domain">Company domain (optional)</Label>
              <Input id="domain" placeholder="acme.com" {...form.register("domain")} />
            </div>

            {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Creating..." : "Create organization"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
