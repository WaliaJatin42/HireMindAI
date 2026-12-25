"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInSchema, totpCodeSchema } from "@/features/auth/schemas/auth-schemas";
import { authClient } from "@/lib/auth-client";

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/onboarding";
  const [mfaStep, setMfaStep] = useState(searchParams.get("mfa") === "1");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const mfaForm = useForm({
    resolver: zodResolver(totpCodeSchema),
    defaultValues: { code: "" },
  });

  async function onSubmit(values) {
    setErrorMessage("");
    setSubmitting(true);
    try {
      const result = await authClient.signIn.email({
        email: values.email,
        password: values.password,
        callbackURL: nextPath,
      });

      if (result.error) {
        if (result.error.code === "EMAIL_NOT_VERIFIED") {
          setErrorMessage("Please verify your email address before signing in.");
          return;
        }
        setErrorMessage(result.error.message || "Invalid email or password.");
        return;
      }

      if (result.data?.twoFactorRedirect) {
        setMfaStep(true);
        return;
      }

      router.push(nextPath);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function onVerifyMfa(values) {
    setErrorMessage("");
    setSubmitting(true);
    try {
      const result = await authClient.twoFactor.verifyTotp({
        code: values.code,
        trustDevice: false,
      });
      if (result.error) {
        setErrorMessage(result.error.message || "Invalid verification code.");
        return;
      }
      router.push(nextPath);
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  async function onGoogleSignIn() {
    setErrorMessage("");
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: nextPath,
    });
    if (result?.error) {
      setErrorMessage(result.error.message || "Google sign-in is not available.");
    }
  }

  if (mfaStep) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Two-factor verification</CardTitle>
          <CardDescription>
            Enter the 6-digit code from your authenticator app to finish signing in.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={mfaForm.handleSubmit(onVerifyMfa)} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="code">Authentication code</Label>
              <Input
                id="code"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="123456"
                {...mfaForm.register("code")}
              />
              {mfaForm.formState.errors.code ? (
                <p className="text-destructive text-xs">{mfaForm.formState.errors.code.message}</p>
              ) : null}
            </div>
            {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting ? "Verifying..." : "Verify & sign in"}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Sign in</CardTitle>
        <CardDescription>Access your HireMind AI organization workspace.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="email">Work email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              {...form.register("email")}
            />
            {form.formState.errors.email ? (
              <p className="text-destructive text-xs">{form.formState.errors.email.message}</p>
            ) : null}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Password</Label>
              <Link
                href="/forgot-password"
                className="text-muted-foreground hover:text-foreground text-xs underline"
              >
                Forgot password?
              </Link>
            </div>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...form.register("password")}
            />
            {form.formState.errors.password ? (
              <p className="text-destructive text-xs">{form.formState.errors.password.message}</p>
            ) : null}
          </div>

          {errorMessage ? <p className="text-destructive text-sm">{errorMessage}</p> : null}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Signing in..." : "Sign in"}
          </Button>
        </form>

        <div className="relative flex items-center py-1">
          <div className="border-border flex-grow border-t" />
          <span className="text-muted-foreground mx-3 text-xs uppercase">or</span>
          <div className="border-border flex-grow border-t" />
        </div>

        <Button type="button" variant="outline" className="w-full" onClick={onGoogleSignIn}>
          Continue with Google
        </Button>
      </CardContent>
      <CardFooter className="justify-center">
        <p className="text-muted-foreground text-sm">
          New here?{" "}
          <Link href="/sign-up" className="text-foreground font-medium underline">
            Create an account
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInContent />
    </Suspense>
  );
}
