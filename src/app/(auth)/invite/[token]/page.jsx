"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";

export default function AcceptInvitePage() {
  const { token } = useParams();
  const router = useRouter();
  const [invite, setInvite] = useState(null);
  const [errorMessage, setErrorMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadInvite() {
      try {
        const response = await fetch(`/api/invitations/${encodeURIComponent(token)}`);
        const json = await response.json();
        if (!response.ok) {
          if (active) setErrorMessage(json.error?.message || "Invitation not found.");
          return;
        }
        if (active) setInvite(json.data);
      } catch {
        if (active) setErrorMessage("Could not load invitation details.");
      } finally {
        if (active) setLoading(false);
      }
    }
    if (token) loadInvite();
    return () => {
      active = false;
    };
  }, [token]);

  async function onAccept() {
    setErrorMessage("");
    setAccepting(true);
    try {
      const response = await fetch(`/api/invitations/${encodeURIComponent(token)}/accept`, {
        method: "POST",
      });
      const json = await response.json();
      if (response.status === 401) {
        router.push(`/sign-in?next=${encodeURIComponent(`/invite/${token}`)}`);
        return;
      }
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not accept invitation.");
        return;
      }
      router.push("/settings/team");
      router.refresh();
    } finally {
      setAccepting(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Organization invitation</CardTitle>
        <CardDescription>
          {loading
            ? "Loading invitation details..."
            : invite
              ? `Join ${invite.organizationName} on HireMind AI.`
              : "This invitation could not be loaded."}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {invite ? (
          <div className="space-y-2 rounded-md border p-4 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Organization</span>
              <span className="font-medium">{invite.organizationName}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium">{invite.email}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Role</span>
              <Badge variant="secondary">{invite.role}</Badge>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Status</span>
              <Badge variant={invite.status === "pending" ? "default" : "destructive"}>
                {invite.status}
              </Badge>
            </div>
          </div>
        ) : null}

        {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

        {invite?.status === "pending" ? (
          <Button className="w-full" onClick={onAccept} disabled={accepting}>
            {accepting ? "Accepting..." : "Accept invitation"}
          </Button>
        ) : null}
      </CardContent>
      <CardFooter className="justify-center">
        <Link href="/sign-in" className="text-sm font-medium underline">
          Sign in with another account
        </Link>
      </CardFooter>
    </Card>
  );
}
