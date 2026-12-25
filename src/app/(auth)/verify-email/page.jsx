"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { authClient } from "@/lib/auth-client";

export default function VerifyEmailPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [sending, setSending] = useState(false);

  async function onResend(event) {
    event.preventDefault();
    setMessage("");
    setErrorMessage("");
    setSending(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: "/onboarding",
      });
      if (result.error) {
        setErrorMessage(result.error.message || "Could not resend verification email.");
        return;
      }
      setMessage("Verification email sent. Please check your inbox.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Verify your email</CardTitle>
        <CardDescription>
          Enter your email to receive a new verification link before accessing your organization.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onResend} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </div>
          {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
          {message ? <p className="text-sm text-emerald-700 dark:text-emerald-400">{message}</p> : null}
          <Button type="submit" className="w-full" disabled={sending}>
            {sending ? "Sending..." : "Resend verification email"}
          </Button>
        </form>
      </CardContent>
      <CardFooter className="justify-center">
        <Link href="/sign-in" className="text-sm font-medium underline">
          Back to sign in
        </Link>
      </CardFooter>
    </Card>
  );
}
