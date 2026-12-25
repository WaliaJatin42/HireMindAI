"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Link2, MailCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { forgotPasswordSchema } from "@/features/auth/schemas/auth-schemas";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [sentEmail, setSentEmail] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  async function onSubmit(values) {
    setErrorMessage("");
    setSubmitting(true);
    try {
      const result = await authClient.requestPasswordReset({
        email: values.email,
        redirectTo: "/reset-password",
      });
      if (result.error) {
        setErrorMessage(result.error.message || "Could not send password reset email.");
        return;
      }
      setSentEmail(values.email);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
      <div className="mb-5 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
            {sentEmail ? <MailCheck className="size-[15px]" /> : <Link2 className="size-[15px]" />}
          </span>
          <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            ACCOUNT RECOVERY
          </span>
        </div>
        <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
          {sentEmail ? "Check your inbox" : "Forgot your password?"}
        </h2>
        <p className="text-[13px] text-[#526079]">
          {sentEmail
            ? `If an account exists for ${sentEmail}, we sent a secure reset link.`
            : "Enter your email and we’ll send you a secure reset link."}
        </p>
      </div>

      {!sentEmail ? (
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
            {submitting ? "Sending…" : "Send reset link"}
          </button>
        </form>
      ) : (
        <div className="rounded-[10px] bg-[#dff5eb] px-3.5 py-3 text-[12px] text-[#14533c]">
          Open the link from your email to choose a new password.
        </div>
      )}

      <p className="mt-5 text-center">
        <Link
          href="/sign-in"
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#4d48d2] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          Back to log in
        </Link>
      </p>
    </div>
  );
}
