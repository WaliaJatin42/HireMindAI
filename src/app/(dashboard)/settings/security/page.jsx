"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Check, Copy, LogOut, ShieldCheck } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { useCallback, useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mfaEnableSchema, totpCodeSchema } from "@/features/auth/schemas/auth-schemas";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { authClient } from "@/lib/auth-client";

export default function SecuritySettingsPage() {
  const router = useRouter();
  const confirm = useConfirm();
  const [sessions, setSessions] = useState([]);
  const [mfaSetup, setMfaSetup] = useState(null);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [backupCodes, setBackupCodes] = useState([]);
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedCode, setCopiedCode] = useState("");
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

  // Generate QR code locally in the browser so the otpauth URI/secret never leaves the device.
  useEffect(() => {
    let active = true;
    if (!mfaSetup?.totpURI) {
      return;
    }
    async function generateQr() {
      try {
        const dataUrl = await QRCode.toDataURL(mfaSetup.totpURI, {
          width: 220,
          margin: 2,
          color: { dark: "#18223a", light: "#ffffff" },
        });
        if (active) setQrDataUrl(dataUrl);
      } catch {
        if (active) setErrorMessage("Could not render QR code. Please try again.");
      }
    }
    generateQr();
    return () => {
      active = false;
    };
  }, [mfaSetup]);

  async function onStartMfa(values) {
    setErrorMessage("");
    setSuccessMessage("");
    setQrDataUrl("");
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
    setQrDataUrl("");
    verifyForm.reset();
    setSuccessMessage(
      "MFA is now active! Your current session stays signed in — the next time you log in, HireMind will ask for your 6-digit authenticator code.",
    );
    await loadData();
  }

  async function onCopyAllBackupCodes() {
    if (backupCodes.length === 0) return;
    await navigator.clipboard.writeText(backupCodes.join("\n"));
    setCopiedAll(true);
    setTimeout(() => setCopiedAll(false), 2500);
  }

  async function onCopySingleCode(code) {
    await navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(""), 1800);
  }

  async function onSignOutAndTestMfa() {
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  async function onRevokeSession(sessionId) {
    const ok = await confirm({
      title: "Revoke this session?",
      description:
        "That browser or device will be signed out of your HireMind AI account immediately.",
      confirmLabel: "Revoke session",
      cancelLabel: "Cancel",
      variant: "destructive",
    });
    if (!ok) return;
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
      <Card className="hm-kpi-card rounded-[16px]">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-[#18223a]">
              <ShieldCheck className="size-5 text-[#4d48d2]" />
              Multi-factor authentication (MFA)
            </CardTitle>
            <Badge
              variant={twoFactorEnabled ? "secondary" : mfaRequired ? "destructive" : "outline"}
            >
              {twoFactorEnabled ? "Enabled" : mfaRequired ? "Required" : "Optional"}
            </Badge>
          </div>
          <CardDescription>
            MFA is mandatory for Super Admin, Owner, and HR Admin accounts.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {errorMessage ? (
            <p className="rounded-[9px] bg-red-50 px-3 py-2 text-sm text-[#dc2626]">
              {errorMessage}
            </p>
          ) : null}
          {successMessage ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-[#dff5eb] px-4 py-3 text-sm text-[#14533c]">
              <span>{successMessage}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onSignOutAndTestMfa}
                className="border-[#17634e]/30 bg-white text-[#14533c] hover:bg-white/90"
              >
                <LogOut className="mr-1.5 size-3.5" />
                Sign out & test 2FA login
              </Button>
            </div>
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

          {twoFactorEnabled && !mfaSetup && !successMessage ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] bg-[#f2f5fc] px-4 py-3 text-sm text-[#526079]">
              <span>
                Two-factor authentication is active. Signing out and logging back in will prompt
                for your 6-digit authenticator code.
              </span>
              <Button type="button" size="sm" variant="outline" onClick={onSignOutAndTestMfa}>
                <LogOut className="mr-1.5 size-3.5" />
                Sign out & test 2FA
              </Button>
            </div>
          ) : null}

          {mfaSetup ? (
            <div className="flex flex-col gap-5 rounded-[14px] border border-[#dde4f0] bg-white/85 p-5 sm:flex-row sm:items-center">
              <div className="flex shrink-0 flex-col items-center gap-2 rounded-[12px] border border-[#dde4f0] bg-white p-3 shadow-xs">
                {qrDataUrl ? (
                  <Image
                    src={qrDataUrl}
                    alt="Scan this QR code with your authenticator app"
                    width={220}
                    height={220}
                    unoptimized
                    className="rounded-md"
                  />
                ) : (
                  <div className="flex size-[220px] items-center justify-center text-xs text-[#526079]">
                    Generating QR code…
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <p className="text-sm font-semibold text-[#18223a]">
                  1. Scan with your authenticator app
                </p>
                <p className="text-xs leading-relaxed text-[#526079]">
                  Open Google Authenticator, Authy, Microsoft Authenticator, or 1Password and scan
                  the QR code.
                </p>
                <p className="pt-1 text-sm font-semibold text-[#18223a]">
                  2. Enter the 6-digit verification code
                </p>
                <form
                  onSubmit={verifyForm.handleSubmit(onVerifyMfa)}
                  className="flex flex-wrap gap-2"
                >
                  <Input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    placeholder="000000"
                    className="max-w-44 font-mono tracking-widest"
                    {...verifyForm.register("code")}
                  />
                  <Button type="submit">Verify & activate</Button>
                </form>
              </div>
            </div>
          ) : null}

          {backupCodes.length > 0 ? (
            <div className="space-y-3 rounded-[14px] border border-[#dde4f0] bg-white/85 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-[#18223a]">Recovery codes</p>
                  <p className="text-xs text-[#526079]">
                    Save these somewhere safe. Each code can be used once if you lose your device.
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onCopyAllBackupCodes}
                  className="gap-1.5"
                >
                  {copiedAll ? (
                    <>
                      <Check className="size-3.5 text-[#17634e]" />
                      Copied all!
                    </>
                  ) : (
                    <>
                      <Copy className="size-3.5" />
                      Copy all codes
                    </>
                  )}
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-2 font-mono text-xs sm:grid-cols-5">
                {backupCodes.map((code) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => onCopySingleCode(code)}
                    title="Click to copy code"
                    className="flex items-center justify-center gap-1 rounded-md border border-[#dde4f0] bg-[#f2f5fc] px-2 py-1.5 text-[#18223a] transition-colors hover:bg-[#eeedff]"
                  >
                    <span>{code}</span>
                    {copiedCode === code ? (
                      <Check className="size-3 text-[#17634e]" />
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="hm-kpi-card rounded-[16px]">
        <CardHeader>
          <CardTitle className="text-[#18223a]">Active sessions</CardTitle>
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
