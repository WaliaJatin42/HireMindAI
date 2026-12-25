"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mfaEnableSchema, totpCodeSchema } from "@/features/auth/schemas/auth-schemas";
import { authClient } from "@/lib/auth-client";

export default function SecuritySettingsPage() {
  const [sessions, setSessions] = useState([]);
  const [mfaSetup, setMfaSetup] = useState(null);
  const [backupCodes, setBackupCodes] = useState([]);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  const enableForm = useForm({
    resolver: zodResolver(mfaEnableSchema),
    defaultValues: { password: "" },
  });

  const verifyForm = useForm({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: "" },
  });

  const loadData = useCallback(async () => {
    const [sessionsRes, orgsRes] = await Promise.all([
      fetch("/api/sessions"),
      fetch("/api/organizations"),
    ]);
    if (sessionsRes.ok) {
      const json = await sessionsRes.json();
      setSessions(json.data.sessions ?? []);
    }
    if (orgsRes.ok) {
      const json = await orgsRes.json();
      setTwoFactorEnabled(Boolean(json.data.twoFactorEnabled));
      setMfaRequired(Boolean(json.data.mfaRequired));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      const [sessionsRes, orgsRes] = await Promise.all([
        fetch("/api/sessions"),
        fetch("/api/organizations"),
      ]);
      if (!active) return;
      if (sessionsRes.ok) {
        const json = await sessionsRes.json();
        setSessions(json.data.sessions ?? []);
      }
      if (orgsRes.ok) {
        const json = await orgsRes.json();
        setTwoFactorEnabled(Boolean(json.data.twoFactorEnabled));
        setMfaRequired(Boolean(json.data.mfaRequired));
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onStartMfa(values) {
    setErrorMessage("");
    setSuccessMessage("");
    const result = await authClient.twoFactor.enable({
      password: values.password,
      issuer: "HireMind AI",
    });
    if (result.error) {
      setErrorMessage(result.error.message || "Could not start MFA setup.");
      return;
    }
    setMfaSetup(result.data);
    setBackupCodes(result.data?.backupCodes ?? []);
    enableForm.reset();
  }

  async function onVerifyMfa(values) {
    setErrorMessage("");
    const result = await authClient.twoFactor.verifyTotp({
      code: values.code,
      trustDevice: false,
    });
    if (result.error) {
      setErrorMessage(result.error.message || "Invalid authenticator code.");
      return;
    }
    setMfaSetup(null);
    verifyForm.reset();
    setSuccessMessage("MFA is now enabled on your account.");
    await loadData();
  }

  async function onRevokeSession(sessionId) {
    setErrorMessage("");
    const response = await fetch(`/api/sessions/${sessionId}`, { method: "DELETE" });
    if (!response.ok) {
      const json = await response.json();
      setErrorMessage(json.error?.message || "Could not revoke session.");
      return;
    }
    await loadData();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle>Multi-factor authentication (MFA)</CardTitle>
            <Badge variant={twoFactorEnabled ? "secondary" : mfaRequired ? "destructive" : "outline"}>
              {twoFactorEnabled ? "Enabled" : mfaRequired ? "Required" : "Optional"}
            </Badge>
          </div>
          <CardDescription>
            MFA is mandatory for Super Admin, Owner, and HR Admin accounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
          {successMessage ? (
            <p className="text-sm text-emerald-700 dark:text-emerald-400">{successMessage}</p>
          ) : null}

          {!twoFactorEnabled && !mfaSetup ? (
            <form onSubmit={enableForm.handleSubmit(onStartMfa)} className="max-w-sm space-y-3">
              <div className="space-y-2">
                <Label htmlFor="mfa-password">Confirm password to enroll</Label>
                <Input id="mfa-password" type="password" {...enableForm.register("password")} />
              </div>
              <Button type="submit">Set up authenticator app</Button>
            </form>
          ) : null}

          {mfaSetup ? (
            <div className="space-y-4 rounded-md border p-4">
              <p className="text-sm font-medium">Add this account to your authenticator app</p>
              <div className="space-y-1">
                <Label>OTP Auth URI</Label>
                <Input readOnly value={mfaSetup.totpURI ?? ""} className="font-mono text-xs" />
              </div>
              <form onSubmit={verifyForm.handleSubmit(onVerifyMfa)} className="flex gap-2">
                <Input
                  inputMode="numeric"
                  placeholder="6-digit code"
                  className="max-w-44"
                  {...verifyForm.register("code")}
                />
                <Button type="submit">Verify & activate</Button>
              </form>
            </div>
          ) : null}

          {backupCodes.length > 0 ? (
            <div className="space-y-2 rounded-md border p-4">
              <p className="text-sm font-medium">Save your backup codes somewhere safe</p>
              <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-5">
                {backupCodes.map((code) => (
                  <code key={code} className="bg-muted rounded px-2 py-1 text-center">
                    {code}
                  </code>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active sessions</CardTitle>
          <CardDescription>Review and revoke signed-in devices for your account.</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
            >
              <div>
                <p className="text-sm font-medium">
                  {s.userAgent || "Unknown browser"}{" "}
                  {s.current ? <Badge variant="secondary">Current</Badge> : null}
                </p>
                <p className="text-muted-foreground text-xs">
                  IP: {s.ipAddress || "unknown"} · expires {new Date(s.expiresAt).toLocaleString()}
                </p>
              </div>
              {!s.current ? (
                <Button variant="outline" size="sm" onClick={() => onRevokeSession(s.id)}>
                  Revoke
                </Button>
              ) : null}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
