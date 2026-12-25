"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateOrganizationSchema } from "@/features/organizations/schemas/org-schemas";

export default function OrganizationSettingsPage() {
  const [role, setRole] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const form = useForm({
    resolver: zodResolver(updateOrganizationSchema),
    defaultValues: { name: "", slug: "", domain: "" },
  });

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch("/api/organizations/current");
        const json = await response.json();
        if (!response.ok) {
          if (active) setErrorMessage(json.error?.message || "Could not load organization.");
          return;
        }
        if (active) {
          setRole(json.data.role);
          form.reset({
            name: json.data.organization.name ?? "",
            slug: json.data.organization.slug ?? "",
            domain: json.data.organization.domain ?? "",
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [form]);

  const canEdit = role === "OWNER";

  async function onSubmit(values) {
    setErrorMessage("");
    setSuccessMessage("");
    setSaving(true);
    try {
      const response = await fetch("/api/organizations/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not update organization.");
        return;
      }
      setSuccessMessage("Organization settings saved.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <CardTitle>Organization settings</CardTitle>
          {role ? <Badge variant="secondary">{role}</Badge> : null}
        </div>
        <CardDescription>
          Manage your active company workspace. Only Owners can update organization settings.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <p className="text-muted-foreground text-sm">Loading organization...</p>
        ) : (
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Company name</Label>
              <Input id="name" disabled={!canEdit} {...form.register("name")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="slug">Workspace slug</Label>
              <Input id="slug" disabled={!canEdit} {...form.register("slug")} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="domain">Company domain</Label>
              <Input id="domain" disabled={!canEdit} {...form.register("domain")} />
            </div>

            {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
            {successMessage ? (
              <p className="text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
            ) : null}

            {canEdit ? (
              <Button type="submit" disabled={saving}>
                {saving ? "Saving..." : "Save changes"}
              </Button>
            ) : null}
          </form>
        )}
      </CardContent>
    </Card>
  );
}
