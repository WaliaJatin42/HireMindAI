"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, Mail, ShieldCheck, User } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { signUpSchema } from "@/features/auth/schemas/auth-schemas";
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

function StepProgressBar({ activeStep = 1 }) {
  return (
    <div className="mb-5 grid grid-cols-4 gap-2" aria-label={`Step ${activeStep} of 4`}>
      {[1, 2, 3, 4].map((step) => (
        <span
          key={step}
          className={`h-[3px] rounded-full transition-colors ${
            step <= activeStep ? "bg-[#4d48d2]" : "bg-[#dfe5f2]"
          }`}
        />
      ))}
    </div>
  );
}

export default function SignUpPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [submittedEmail, setSubmittedEmail] = useState("");
  const [resendNotice, setResendNotice] = useState("");
  const [resending, setResending] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(signUpSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  async function onSubmit(values) {
    setErrorMessage("");
    setSubmitting(true);
    try {
      const result = await authClient.signUp.email({
        name: values.name,
        email: values.email,
        password: values.password,
        callbackURL: "/onboarding",
      });

      if (result.error) {
        setErrorMessage(result.error.message || "Could not create your account.");
        return;
      }

      setSubmittedEmail(values.email);
    } finally {
      setSubmitting(false);
    }
  }

  async function onGoogleSignUp() {
    setErrorMessage("");
    const result = await authClient.signIn.social({
      provider: "google",
      callbackURL: "/onboarding",
    });
    if (result?.error) {
      setErrorMessage(result.error.message || "Google sign-in is not available.");
    }
  }

  async function onResendVerification() {
    if (!submittedEmail) return;
    setResending(true);
    setResendNotice("");
    setErrorMessage("");
    try {
      const result = await authClient.sendVerificationEmail({
        email: submittedEmail,
        callbackURL: "/onboarding",
      });
      if (result?.error) {
        setErrorMessage(result.error.message || "Could not resend verification email.");
        return;
      }
      setResendNotice("Verification email sent again. Check your inbox and spam folder.");
    } finally {
      setResending(false);
    }
  }

  if (submittedEmail) {
    return (
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <StepProgressBar activeStep={2} />
        <div className="mb-5 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
              <Mail className="size-[15px]" />
            </span>
            <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
              STEP 2 OF 4 / EMAIL VERIFICATION
            </span>
          </div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
            Verify your email
          </h2>
          <p className="text-[13px] text-[#526079]">
            We sent a verification link to {submittedEmail}.
          </p>
        </div>

        <div className="mb-4 flex items-start gap-2.5 rounded-[10px] bg-[#f1f0ff] px-3.5 py-3">
          <ShieldCheck className="mt-0.5 size-[16px] shrink-0 text-[#4d48d2]" />
          <div className="space-y-0.5">
            <p className="text-[12px] font-bold text-[#4d48d2]">Check your inbox</p>
            <p className="text-[11px] leading-snug text-[#526079]">
              Open the link in your email to finish verifying your account.
            </p>
          </div>
        </div>

        {errorMessage ? (
          <p className="mb-3 rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
            {errorMessage}
          </p>
        ) : null}
        {resendNotice ? (
          <p className="mb-3 rounded-[9px] bg-[#dff5eb] px-3 py-2 text-[12px] text-[#14533c]">
            {resendNotice}
          </p>
        ) : null}

        <div className="space-y-2.5">
          <a
            href="mailto:"
            className="flex h-[42px] w-full items-center justify-center rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95"
          >
            Open email
          </a>
          <button
            type="button"
            disabled={resending}
            onClick={onResendVerification}
            className="flex h-[42px] w-full items-center justify-center rounded-[9px] border border-[#dde4f0] bg-white text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-[#f6f8fc] disabled:opacity-60"
          >
            {resending ? "Sending…" : "Resend verification email"}
          </button>
        </div>

        <p className="mt-5 text-center text-[12px] font-semibold text-[#4d48d2]">
          <button
            type="button"
            onClick={() => {
              setSubmittedEmail("");
              setResendNotice("");
              setErrorMessage("");
            }}
            className="hover:underline"
          >
            Use a different email
          </button>
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
      <StepProgressBar activeStep={1} />

      <div className="mb-6 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
            <User className="size-[15px]" />
          </span>
          <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            STEP 1 OF 4 / CREATE ACCOUNT
          </span>
        </div>
        <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
          Create your account
        </h2>
        <p className="text-[13px] text-[#526079]">Get started with your hiring workspace.</p>
      </div>

      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="name" className="block text-[12px] font-semibold text-[#18223a]">
            Full name
          </label>
          <input
            id="name"
            type="text"
            autoComplete="name"
            placeholder="Olivia Reed"
            className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
            {...form.register("name")}
          />
          {form.formState.errors.name ? (
            <p className="text-[11px] text-[#dc2626]">{form.formState.errors.name.message}</p>
          ) : null}
        </div>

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
              autoComplete="new-password"
              placeholder="At least 8 characters"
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
          {submitting ? "Creating account…" : "Create account"}
        </button>
      </form>

      <button
        type="button"
        onClick={onGoogleSignUp}
        className="mt-3 flex h-[42px] w-full items-center justify-center gap-2.5 rounded-[9px] border border-[#dde4f0] bg-white text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-[#f6f8fc]"
      >
        <GoogleIcon />
        Continue with Google
      </button>

      <p className="mt-5 text-center text-[12px] font-medium text-[#4d48d2]">
        <Link href="/sign-in" className="hover:underline">
          Already have an account? Log in
        </Link>
      </p>
    </div>
  );
}
