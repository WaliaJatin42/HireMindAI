"use client";

import { ArrowLeft, Briefcase, Plus, UserPlus, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { PageLoader } from "@/components/ui/rise-loader";

const COMPANY_SIZES = [
  "1–10 employees",
  "11–50 employees",
  "51–200 employees",
  "201–500 employees",
  "500+ employees",
];

const INVITE_ROLES = [
  { value: "RECRUITER", label: "Recruiter" },
  { value: "HR_ADMIN", label: "HR Admin" },
  { value: "HIRING_MANAGER", label: "Hiring Manager" },
  { value: "INTERVIEWER", label: "Interviewer" },
];

function slugify(name) {
  return String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 63);
}

function StepProgressBar({ activeStep = 3 }) {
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

/**
 * Steps 3 & 4 of onboarding matching uploaded Figma screenshots:
 * - Step 3: Create your organisation (`POST /api/organizations`)
 * - Step 4: Invite your team (`POST /api/organizations/current/invitations`)
 */
function OnboardingContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forceNewOrg = searchParams.get("new") === "1";

  const [checkingOrg, setCheckingOrg] = useState(!forceNewOrg);
  const [step, setStep] = useState(3);

  // If the signed-in user already belongs to an organization, skip onboarding and go straight to /dashboard.
  useEffect(() => {
    if (forceNewOrg) return;
    let active = true;
    async function checkExistingOrg() {
      try {
        const res = await fetch("/api/organizations");
        if (!active) return;
        if (res.status === 401) {
          router.replace("/sign-in");
          return;
        }
        if (res.ok) {
          const json = await res.json();
          const orgs = json.data?.organizations ?? [];
          if (orgs.length > 0) {
            router.replace("/dashboard");
            return;
          }
        }
      } finally {
        if (active) setCheckingOrg(false);
      }
    }
    checkExistingOrg();
    return () => {
      active = false;
    };
  }, [forceNewOrg, router]);

  // Step 3 state
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [companySize, setCompanySize] = useState("11–50 employees");
  const [mfaSetupRequired, setMfaSetupRequired] = useState(false);

  // Step 4 state
  const [invites, setInvites] = useState([{ email: "", role: "RECRUITER" }]);
  const [inviteNotice, setInviteNotice] = useState("");

  const [errorMessage, setErrorMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function onCreateOrg(event) {
    event.preventDefault();
    setErrorMessage("");
    const cleanName = name.trim();
    const cleanSlug = slugify(slug || cleanName);

    if (cleanName.length < 2) {
      setErrorMessage("Organisation name must be at least 2 characters.");
      return;
    }
    if (cleanSlug.length < 2) {
      setErrorMessage("Enter a valid workspace URL slug.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: cleanName,
          slug: cleanSlug,
          domain: "",
        }),
      });
      const json = await response.json();
      if (response.status === 401) {
        router.push("/sign-in?next=/onboarding");
        return;
      }
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not create organisation.");
        return;
      }
      setMfaSetupRequired(Boolean(json.data?.mfaSetupRequired));
      setStep(4);
    } finally {
      setSubmitting(false);
    }
  }

  function updateInviteRow(index, field, value) {
    setInvites((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  }

  function addInviteRow() {
    setInvites((prev) => [...prev, { email: "", role: "RECRUITER" }]);
  }

  function removeInviteRow(index) {
    setInvites((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function onSendInvitations(event) {
    event.preventDefault();
    setErrorMessage("");
    setInviteNotice("");

    const validRows = invites.filter((r) => r.email.trim().length > 0);
    if (validRows.length === 0) {
      router.push(mfaSetupRequired ? "/settings/security?required=1" : "/dashboard");
      router.refresh();
      return;
    }

    setSubmitting(true);
    try {
      const failures = [];
      let sentCount = 0;

      for (const row of validRows) {
        const res = await fetch("/api/organizations/current/invitations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: row.email.trim(),
            role: row.role,
          }),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) {
          failures.push(`${row.email}: ${json.error?.message || "Failed"}`);
        } else {
          sentCount += 1;
        }
      }

      if (failures.length > 0 && sentCount === 0) {
        setErrorMessage(failures.join(" · "));
        return;
      }

      if (failures.length > 0) {
        setInviteNotice(`Sent ${sentCount} invitation(s). Some failed: ${failures.join(" · ")}`);
        return;
      }

      router.push(mfaSetupRequired ? "/settings/security?required=1" : "/dashboard");
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  if (checkingOrg) {
    return (
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <PageLoader compact label="Checking your workspace…" />
      </div>
    );
  }

  // Image 3: Step 4 of 4 — Invite your team
  if (step === 4) {
    return (
      <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
        <StepProgressBar activeStep={4} />

        <div className="mb-5 space-y-2">
          <div className="flex items-center gap-2.5">
            <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
              <UserPlus className="size-[15px]" />
            </span>
            <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
              STEP 4 OF 4 / TEAM SETUP
            </span>
          </div>
          <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
            Invite your team
          </h2>
          <p className="text-[13px] text-[#526079]">
            Give teammates access to the right parts of your workspace.
          </p>
        </div>

        <form onSubmit={onSendInvitations} className="space-y-4">
          <div className="space-y-3">
            {invites.map((row, index) => (
              <div key={index} className="space-y-2.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor={`invite-email-${index}`}
                      className="block text-[12px] font-semibold text-[#18223a]"
                    >
                      Work email
                    </label>
                    {invites.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => removeInviteRow(index)}
                        className="text-[#526079] hover:text-[#dc2626]"
                        aria-label="Remove teammate"
                      >
                        <X className="size-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <input
                    id={`invite-email-${index}`}
                    type="email"
                    placeholder="sam@northstar.studio"
                    value={row.email}
                    onChange={(e) => updateInviteRow(index, "email", e.target.value)}
                    className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={`invite-role-${index}`}
                    className="block text-[12px] font-semibold text-[#18223a]"
                  >
                    Workspace role
                  </label>
                  <select
                    id={`invite-role-${index}`}
                    value={row.role}
                    onChange={(e) => updateInviteRow(index, "role", e.target.value)}
                    className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
                  >
                    {INVITE_ROLES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addInviteRow}
            className="flex w-full items-center justify-center gap-1.5 text-[12px] font-semibold text-[#4d48d2] hover:underline"
          >
            <Plus className="size-3.5" />
            Add another teammate
          </button>

          {errorMessage ? (
            <p className="rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
              {errorMessage}
            </p>
          ) : null}
          {inviteNotice ? (
            <p className="rounded-[9px] bg-[#dff5eb] px-3 py-2 text-[12px] text-[#14533c]">
              {inviteNotice}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="h-[42px] w-full rounded-[9px] bg-[#4d48d2] text-[13px] font-semibold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
          >
            {submitting ? "Sending…" : "Send invitations"}
          </button>
        </form>

        <p className="mt-4 text-center text-[12px] font-semibold text-[#4d48d2]">
          <Link href="/dashboard" className="hover:underline">
            Skip for now · Go to dashboard
          </Link>
        </p>
      </div>
    );
  }

  // Image 2: Step 3 of 4 — Create your organisation
  return (
    <div className="rounded-[20px] border border-white bg-white/95 p-[32px] shadow-[0_14px_40px_rgba(71,86,142,0.10)]">
      <StepProgressBar activeStep={3} />

      <div className="mb-5 space-y-2">
        <div className="flex items-center gap-2.5">
          <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
            <Briefcase className="size-[15px]" />
          </span>
          <span className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            STEP 3 OF 4 / WORKSPACE SETUP
          </span>
        </div>
        <h2 className="text-[26px] leading-tight font-bold tracking-tight text-[#18223a]">
          Create your organisation
        </h2>
        <p className="text-[13px] text-[#526079]">
          Set up a shared workspace for your hiring team.
        </p>
      </div>

      <form onSubmit={onCreateOrg} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="org-name" className="block text-[12px] font-semibold text-[#18223a]">
            Organisation name
          </label>
          <input
            id="org-name"
            type="text"
            required
            value={name}
            onChange={(e) => {
              const nextName = e.target.value;
              setName(nextName);
              if (!slugEdited) {
                setSlug(slugify(nextName));
              }
            }}
            placeholder="Northstar Studio"
            className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor="org-slug" className="block text-[12px] font-semibold text-[#18223a]">
            Workspace URL
          </label>
          <div className="flex h-[42px] items-center overflow-hidden rounded-[9px] border border-[#dde4f0] bg-white focus-within:border-[#4d48d2] focus-within:ring-2 focus-within:ring-[#4d48d2]/15">
            <span className="shrink-0 pl-3 text-[13px] text-[#526079]">hiremind.ai/</span>
            <input
              id="org-slug"
              type="text"
              required
              value={slug}
              onChange={(e) => {
                setSlugEdited(true);
                setSlug(e.target.value);
              }}
              placeholder="northstar-studio"
              className="h-full w-full bg-transparent pr-3 text-[13px] text-[#18223a] placeholder:text-[#8b98ae] focus:outline-none"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="org-size" className="block text-[12px] font-semibold text-[#18223a]">
            Company size
          </label>
          <select
            id="org-size"
            value={companySize}
            onChange={(e) => setCompanySize(e.target.value)}
            className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none focus:ring-2 focus:ring-[#4d48d2]/15"
          >
            {COMPANY_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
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
          {submitting ? "Creating…" : "Create organisation"}
        </button>
      </form>

      <p className="mt-4 text-center">
        <Link
          href="/sign-in"
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#4d48d2] hover:underline"
        >
          <ArrowLeft className="size-3.5" />
          Back
        </Link>
      </p>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<PageLoader compact label="Loading…" />}>
      <OnboardingContent />
    </Suspense>
  );
}
