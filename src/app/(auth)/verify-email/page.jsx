"use client";

import { Mail, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { authClient } from "@/lib/auth-client";

function StepProgressBar({ activeStep = 2 }) {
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

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";

  const [email, setEmail] = useState(initialEmail);
  const [editingEmail, setEditingEmail] = useState(!initialEmail);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [sending, setSending] = useState(false);

  async function onResend(event) {
    event?.preventDefault();
    const targetEmail = email.trim();
    if (!targetEmail) {
      setEditingEmail(true);
      setErrorMessage("Enter your email address first.");
      return;
    }
    setMessage("");
    setErrorMessage("");
    setSending(true);
    try {
      const result = await authClient.sendVerificationEmail({
        email: targetEmail,
        callbackURL: "/onboarding",
      });
      if (result?.error) {
        setErrorMessage(result.error.message || "Could not resend verification email.");
        return;
      }
      setEditingEmail(false);
      setMessage("Verification email sent. Please check your inbox.");
    } finally {
      setSending(false);
    }
  }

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
          {email
            ? `We sent a verification link to ${email}.`
            : "Enter your work email to receive a new verification link."}
        </p>
      </div>

      {/* Lavender callout box matching screenshot */}
      <div className="mb-4 flex items-start gap-2.5 rounded-[10px] bg-[#f1f0ff] px-3.5 py-3">
        <ShieldCheck className="mt-0.5 size-[16px] shrink-0 text-[#4d48d2]" />
        <div className="space-y-0.5">
          <p className="text-[12px] font-bold text-[#4d48d2]">Check your inbox</p>
          <p className="text-[11px] leading-snug text-[#526079]">
            Open the link in your email to finish verifying your account.
          </p>
        </div>
      </div>

      {editingEmail ? (
        <form onSubmit={onResend} className="mb-3 space-y-1.5">
          <label htmlFor="verify-email-input" className="block text-[12px] font-semibold text-[#18223a]">
            Work email
          </label>
          <input
            id="verify-email-input"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="olivia@northstar.studio"
            className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
          />
        </form>
      ) : null}

      {errorMessage ? (
        <p className="mb-3 rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
          {errorMessage}
        </p>
      ) : null}
      {message ? (
        <p className="mb-3 rounded-[9px] bg-[#dff5eb] px-3 py-2 text-[12px] text-[#14533c]">
          {message}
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
          disabled={sending}
          onClick={onResend}
          className="flex h-[42px] w-full items-center justify-center rounded-[9px] border border-[#dde4f0] bg-white text-[13px] font-semibold text-[#18223a] transition-colors hover:bg-[#f6f8fc] disabled:opacity-60"
        >
          {sending ? "Sending…" : "Resend verification email"}
        </button>
      </div>

      <p className="mt-5 text-center text-[12px] font-semibold text-[#4d48d2]">
        <Link href="/sign-up" className="hover:underline">
          Use a different email
        </Link>
      </p>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={null}>
      <VerifyEmailContent />
    </Suspense>
  );
}
