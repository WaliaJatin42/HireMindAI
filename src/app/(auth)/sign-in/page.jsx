"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, User } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useForm } from "react-hook-form";
import { signInSchema, totpCodeSchema } from "@/features/auth/schemas/auth-schemas";
import { authClient } from "@/lib/auth-client";

function GoogleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.5c-.2 1.2-1.5 3.6-5.5 3.6-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3 14.6 2 12 2 6.5 2 2 6.5 2 12s4.5 10 10 10c5.8 0 9.6-4.1 9.6-9.8 0-.7-.1-1.2-.2-1.7H12z"
      />
      <path
        fill="#34A853"
        d="M3.2 7.3l3.2 2.4C7.3 7.6 9.5 6 12 6c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.8 3 14.6 2 12 2 8.1 2 4.8 4.2 3.2 7.3z"
      />
      <path
        fill="#FBBC05"
        d="M12 22c2.5 0 4.7-.8 6.3-2.3l-3-2.4c-.8.6-1.9 1-3.3 1-2.5 0-4.7-1.7-5.5-4l-3.2 2.5C4.8 19.8 8.1 22 12 22z"
      />
      <path
        fill="#4285F4"
        d="M21.6 12.2c0-.7-.1-1.2-.2-1.7H12v3.9h5.5c-.3 1.3-1 2.4-2.2 3.1l3 2.4c1.8-1.6 3.3-4.1 3.3-7.7z"
      />
    </svg>
  );
}

function SignInContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get("next") || "/onboarding";
  const [mfaStep, setMfaStep] = useState(searchParams.get("mfa") === "1");
  const [showPassword, setShowPassword] = useState(false);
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
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <div className="mb-5 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-[30px] items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
              <User className="size-[15px]" />
            </span>
            <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
              SECURITY CHECK
            </span>
          </div>
          <h2 className="text-[24px] font-bold tracking-tight text-[#18223a]">
            Verify it’s you
          </h2>
          <p className="text-[13px] text-[#526079]">
            Enter the 6-digit code from your authenticator app to finish signing in.
          </p>
        </div>

        <form onSubmit={mfaForm.handleSubmit(onVerifyMfa)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="code" className="block text-[12px] font-semibold text-[#18223a]">
              Authentication code
            </label>
            <input
              id="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="123456"
              className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
              {...mfaForm.register("code")}
            />
            {mfaForm.formState.errors.code ? (
              <p className="text-[11px] text-[#dc2626]">{mfaForm.formState.errors.code.message}</p>
            ) : null}
          </div>

          {errorMessage ? (
            <p className="rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
              {errorMessage}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="h-[42px] w-full rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {submitting ? "Verifying…" : "Verify & log in"}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
      <div className="mb-6 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
            <User className="size-[15px]" />
          </span>
          <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            WELCOME BACK
          </span>
        </div>
        <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
          Log in to HireMind
        </h2>
        <p className="text-[13px] text-[#526079]">
          Pick up where you left off in your hiring workspace.
        </p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="email" className="block text-[12px] font-semibold text-[#18223a]">
            Work email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="olivia@northstar.studio"
            className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
            {...form.register("email")}
          />
          {form.formState.errors.email ? (
            <p className="text-[11px] text-[#dc2626]">{form.formState.errors.email.message}</p>
          ) : null}
        </div>

        <div className="space-y-1.5">
          <label htmlFor="password" className="block text-[12px] font-semibold text-[#18223a]">
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="••••••••••••"
              className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 pr-10 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
              {...form.register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#526079] transition-colors hover:text-[#18223a]"
            >
              {showPassword ? <EyeOff className="size-[15px]" /> : <Eye className="size-[15px]" />}
            </button>
          </div>
          {form.formState.errors.password ? (
            <p className="text-[11px] text-[#dc2626]">{form.formState.errors.password.message}</p>
          ) : null}
        </div>

        <div className="text-center">
          <Link
            href="/forgot-password"
            className="text-[12px] font-semibold text-[#4d48d2] hover:underline"
          >
            Forgot password?
          </Link>
        </div>

        {errorMessage ? (
          <p className="rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
            {errorMessage}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={submitting}
          className="h-[42px] w-full rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
        >
          {submitting ? "Logging in…" : "Log in"}
        </button>
      </form>

      <button
        type="button"
        onClick={onGoogleSignIn}
        className="mt-3 flex h-[42px] w-full items-center justify-center gap-2.5 rounded-[9px] border border-[#dde4f0] bg-white text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-[#f6f8fc]"
      >
        <GoogleIcon />
        Continue with Google
      </button>

      <p className="mt-5 text-center text-[12px] font-medium text-[#4d48d2]">
        <Link href="/sign-up" className="hover:underline">
          New to HireMind? Create an account
        </Link>
      </p>
    </div>
  );
}

export default function SignInPage() {
  return (
    <Suspense fallback={null}>
      <SignInContent />
    </Suspense>
  );
}
