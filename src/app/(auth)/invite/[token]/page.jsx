"use client";

import { AlertTriangle, Briefcase } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { PageLoader } from "@/components/ui/rise-loader";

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
      router.push("/dashboard");
      router.refresh();
    } finally {
      setAccepting(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <PageLoader compact label="Loading invitation details…" />
      </div>
    );
  }

  // Image 6: Expired / revoked / invalid invitation state
  if (!invite || invite.status !== "pending") {
    return (
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <div className="mb-5 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#fef1f2] text-[#c93446]">
              <AlertTriangle className="size-[15px]" />
            </span>
            <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
              INVITATION STATUS
            </span>
          </div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
            This invitation has expired
          </h2>
          <p className="text-[13px] text-[#526079]">
            For your security, this invitation link is no longer valid.
          </p>
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-[10px] bg-[#fef1f2] px-3.5 py-3">
          <AlertTriangle className="mt-0.5 size-[16px] shrink-0 text-[#c93446]" />
          <div className="space-y-0.5">
            <p className="text-[12px] font-bold text-[#b8283b]">
              The invite link is no longer active
            </p>
            <p className="text-[11px] leading-snug text-[#7a3c44]">
              {errorMessage ||
                "Ask your workspace administrator to send you a fresh invitation."}
            </p>
          </div>
        </div>

        <Link
          href="/sign-in"
          className="flex h-[42px] w-full items-center justify-center rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95"
        >
          Back to log in
        </Link>
      </div>
    );
  }

  // Pending invitation acceptance card matching the same Figma system
  return (
    <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
      <div className="mb-5 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
            <Briefcase className="size-[15px]" />
          </span>
          <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            TEAM INVITATION
          </span>
        </div>
        <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
          Join {invite.organizationName}
        </h2>
        <p className="text-[13px] text-[#526079]">
          You’ve been invited to collaborate on HireMind AI as <strong>{invite.role}</strong>.
        </p>
      </div>

      <div className="mb-5 space-y-2 rounded-[10px] bg-[#f2f5fc] p-3.5 text-[12px]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#526079]">Organisation</span>
          <span className="font-semibold text-[#18223a]">{invite.organizationName}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#526079]">Invited email</span>
          <span className="font-semibold text-[#18223a]">{invite.email}</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[#526079]">Role</span>
          <span className="rounded-full bg-[#eeedff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d48d2]">
            {invite.role}
          </span>
        </div>
      </div>

      {errorMessage ? (
        <p className="mb-3 rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
          {errorMessage}
        </p>
      ) : null}

      <button
        type="button"
        onClick={onAccept}
        disabled={accepting}
        className="h-[42px] w-full rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
      >
        {accepting ? "Joining workspace…" : "Accept invitation"}
      </button>

      <p className="mt-4 text-center text-[12px] font-semibold text-[#4d48d2]">
        <Link href="/sign-in" className="hover:underline">
          Log in with a different account
        </Link>
      </p>
    </div>
  );
}
