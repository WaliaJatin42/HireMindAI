"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { inviteMemberSchema } from "@/features/organizations/schemas/org-schemas";

const ROLE_OPTIONS = [
  { value: "OWNER", label: "Owner" },
  { value: "HR_ADMIN", label: "HR Admin" },
  { value: "RECRUITER", label: "Recruiter" },
  { value: "HIRING_MANAGER", label: "Hiring Manager" },
  { value: "INTERVIEWER", label: "Interviewer" },
];

export default function TeamSettingsPage() {
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [loading, setLoading] = useState(true);

  const form = useForm({
    resolver: zodResolver(inviteMemberSchema),
    defaultValues: { email: "", role: "RECRUITER" },
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const [membersRes, invitesRes] = await Promise.all([
        fetch("/api/organizations/current/members"),
        fetch("/api/organizations/current/invitations"),
      ]);
      const membersJson = await membersRes.json();
      if (!membersRes.ok) {
        setErrorMessage(membersJson.error?.message || "Could not load team members.");
        return;
      }
      setMembers(membersJson.data.members ?? []);

      if (invitesRes.ok) {
        const invitesJson = await invitesRes.json();
        setInvitations(invitesJson.data.invitations ?? []);
      } else {
        setInvitations([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [membersRes, invitesRes] = await Promise.all([
          fetch("/api/organizations/current/members"),
          fetch("/api/organizations/current/invitations"),
        ]);
        const membersJson = await membersRes.json();
        if (!active) return;
        if (!membersRes.ok) {
          setErrorMessage(membersJson.error?.message || "Could not load team members.");
          return;
        }
        setMembers(membersJson.data.members ?? []);

        if (invitesRes.ok) {
          const invitesJson = await invitesRes.json();
          setInvitations(invitesJson.data.invitations ?? []);
        } else {
          setInvitations([]);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onInvite(values) {
    setErrorMessage("");
    setSuccessMessage("");
    const response = await fetch("/api/organizations/current/invitations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(values),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not send invitation.");
      return;
    }
    form.reset({ email: "", role: "RECRUITER" });
    setSuccessMessage(`Single-use invitation sent to ${values.email}.`);
    await loadData();
  }

  async function onChangeRole(memberId, role) {
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not update role.");
      return;
    }
    await loadData();
  }

  async function onRemoveMember(memberId) {
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/members/${memberId}`, {
      method: "DELETE",
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not remove member.");
      return;
    }
    await loadData();
  }

  async function onRevokeInvite(invitationId) {
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/invitations/${invitationId}`, {
      method: "DELETE",
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not revoke invitation.");
      return;
    }
    await loadData();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Invite a teammate</CardTitle>
          <CardDescription>
            Invitations are single-use links that expire after 72 hours.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onInvite)} className="flex flex-col gap-3 sm:flex-row">
            <div className="flex-1 space-y-1">
              <Label htmlFor="invite-email" className="sr-only">
                Email
              </Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="recruiter@company.com"
                {...form.register("email")}
              />
            </div>
            <select
              aria-label="Role"
              className="border-input bg-background h-9 rounded-md border px-3 text-sm"
              {...form.register("role")}
            >
              {ROLE_OPTIONS.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
            <Button type="submit">Send invite</Button>
          </form>
          {errorMessage ? <p className="text-destructive mt-3 text-sm">{errorMessage}</p> : null}
          {successMessage ? (
            <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Team members</CardTitle>
          <CardDescription>Company roles are strictly scoped to your organization.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-muted-foreground text-sm">Loading team...</p>
          ) : (
            <div className="divide-y">
              {members.map((member) => (
                <div
                  key={member.id}
                  className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-medium">{member.user.name}</p>
                    <p className="text-muted-foreground text-xs">{member.user.email}</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={member.user.twoFactorEnabled ? "secondary" : "outline"}>
                      {member.user.twoFactorEnabled ? "MFA on" : "MFA off"}
                    </Badge>
                    <select
                      aria-label={`Role for ${member.user.email}`}
                      value={member.role}
                      onChange={(e) => onChangeRole(member.id, e.target.value)}
                      className="border-input bg-background h-8 rounded-md border px-2 text-xs"
                    >
                      {ROLE_OPTIONS.map((role) => (
                        <option key={role.value} value={role.value}>
                          {role.label}
                        </option>
                      ))}
                    </select>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onRemoveMember(member.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {invitations.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>Invitations</CardTitle>
          </CardHeader>
          <CardContent className="divide-y">
            {invitations.map((inv) => {
              const status = inv.revokedAt
                ? "revoked"
                : inv.acceptedAt
                  ? "accepted"
                  : new Date(inv.expiresAt) <= new Date()
                    ? "expired"
                    : "pending";
              return (
                <div
                  key={inv.id}
                  className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
                >
                  <div>
                    <p className="text-sm font-medium">{inv.email}</p>
                    <p className="text-muted-foreground text-xs">
                      {inv.role} · expires {new Date(inv.expiresAt).toLocaleString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={status === "pending" ? "secondary" : "outline"}>{status}</Badge>
                    {status === "pending" ? (
                      <Button variant="outline" size="sm" onClick={() => onRevokeInvite(inv.id)}>
                        Revoke
                      </Button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
