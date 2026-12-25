"use client";

import { ArrowRight, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PageLoader } from "@/components/ui/rise-loader";

const COMPANY_SIZES = [
  "1–10 employees",
  "11–50 employees",
  "51–200 employees",
  "201–500 employees",
  "500+ employees",
];

/**
 * Organisation settings screen matching Figma frame 16 & uploaded screenshot.
 * Uses real `GET/PATCH /api/organizations/current` + live member count & owner lookup.
 */
export default function OrganizationSettingsPage() {
  const [activeTab, setActiveTab] = useState("general"); // "general" | "security" | "preferences"
  const [role, setRole] = useState("");
  const [ownerName, setOwnerName] = useState("—");
  const [seatsUsed, setSeatsUsed] = useState(0);

  const [initialData, setInitialData] = useState({ name: "", slug: "", domain: "" });
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [companySize, setCompanySize] = useState("11–50 employees");
  const [contactEmail, setContactEmail] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [orgRes, membersRes] = await Promise.all([
          fetch("/api/organizations/current"),
          fetch("/api/organizations/current/members"),
        ]);
        const json = await orgRes.json();
        if (!active) return;
        if (!orgRes.ok) {
          setErrorMessage(json.error?.message || "Could not load organisation.");
          return;
        }
        const org = json.data.organization;
        setRole(json.data.role);
        setTwoFactorEnabled(Boolean(json.data.twoFactorEnabled));
        setInitialData({
          name: org.name ?? "",
          slug: org.slug ?? "",
          domain: org.domain ?? "",
        });
        setName(org.name ?? "");
        setSlug(org.slug ?? "");
        setContactEmail(org.domain ?? "");

        if (membersRes.ok) {
          const membersJson = await membersRes.json();
          const list = membersJson.data.members ?? [];
          setSeatsUsed(list.length);
          const owner = list.find((m) => m.role === "OWNER") || list[0];
          if (owner?.user) {
            setOwnerName(owner.user.name || owner.user.email || "—");
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const canEdit = role === "OWNER";

  async function onSave(event) {
    event.preventDefault();
    setErrorMessage("");
    setSuccessMessage("");
    setSaving(true);
    try {
      const response = await fetch("/api/organizations/current", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          slug: slug.trim(),
          domain: contactEmail.trim(),
        }),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not update organisation.");
        return;
      }
      const updated = json.data.organization;
      setInitialData({
        name: updated.name ?? "",
        slug: updated.slug ?? "",
        domain: updated.domain ?? "",
      });
      setSuccessMessage("Organisation settings saved.");
    } finally {
      setSaving(false);
    }
  }

  function onCancel() {
    setName(initialData.name);
    setSlug(initialData.slug);
    setContactEmail(initialData.domain);
    setErrorMessage("");
    setSuccessMessage("");
  }

  return (
    <div className="flex flex-col gap-[18px]">
      <header className="space-y-1">
        <p className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
          ORGANISATION &nbsp;/&nbsp; {name || initialData.name || "WORKSPACE"}
        </p>
        <h1 className="text-[30px] leading-tight font-bold tracking-tight text-[#18223a]">
          Organisation settings
        </h1>
        <p className="text-[13px] text-[#526079]">
          Update the workspace details your team sees.
        </p>
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { key: "general", label: "General" },
          { key: "security", label: "Security" },
          { key: "preferences", label: "Preferences" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key)}
            className={`rounded-[8px] px-3 py-1.5 text-[12px] font-semibold transition-colors ${
              activeTab === tab.key
                ? "bg-[#eeedff] text-[#4d48d2]"
                : "text-[#526079] hover:bg-white/70 hover:text-[#18223a]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <PageLoader label="Loading organisation settings…" />
      ) : activeTab === "general" ? (
        <div className="flex flex-col items-start gap-[16px] lg:flex-row">
          {/* Left card: Organisation profile */}
          <section className="hm-kpi-card w-full flex-1 rounded-[16px] p-[22px]">
            <div className="mb-5 space-y-1">
              <h2 className="text-[18px] font-bold text-[#18223a]">Organisation profile</h2>
              <p className="text-[12px] text-[#526079]">
                Manage your company’s name, URL and workspace details.
              </p>
            </div>

            <form onSubmit={onSave} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="org-settings-name"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Organisation name
                </label>
                <input
                  id="org-settings-name"
                  type="text"
                  disabled={!canEdit}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Northstar Studio"
                  className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none disabled:bg-[#f2f5fc]"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="org-settings-slug"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Workspace URL
                </label>
                <div className="flex h-[42px] items-center overflow-hidden rounded-[9px] border border-[#dde4f0] bg-white focus-within:border-[#4d48d2]">
                  <span className="shrink-0 pl-3 text-[13px] text-[#526079]">hiremind.ai/</span>
                  <input
                    id="org-settings-slug"
                    type="text"
                    disabled={!canEdit}
                    value={slug}
                    onChange={(e) => setSlug(e.target.value)}
                    placeholder="northstar-studio"
                    className="h-full w-full bg-transparent pr-3 text-[13px] text-[#18223a] focus:outline-none disabled:text-[#526079]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="org-settings-size"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Company size
                </label>
                <select
                  id="org-settings-size"
                  disabled={!canEdit}
                  value={companySize}
                  onChange={(e) => setCompanySize(e.target.value)}
                  className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none disabled:bg-[#f2f5fc]"
                >
                  {COMPANY_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="org-settings-contact"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Recruiting contact
                </label>
                <input
                  id="org-settings-contact"
                  type="text"
                  disabled={!canEdit}
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="talent@northstar.studio"
                  className="h-[42px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none disabled:bg-[#f2f5fc]"
                />
              </div>

              {errorMessage ? (
                <p className="rounded-[9px] bg-red-50 px-3 py-2 text-[12px] text-[#dc2626]">
                  {errorMessage}
                </p>
              ) : null}
              {successMessage ? (
                <p className="rounded-[9px] bg-[#dff5eb] px-3 py-2 text-[12px] text-[#14533c]">
                  {successMessage}
                </p>
              ) : null}

              {canEdit ? (
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={onCancel}
                    className="rounded-[9px] border border-[#dde4f0] bg-white px-4 py-2 text-[13px] font-semibold text-[#18223a] hover:bg-[#f2f5fc]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-[9px] bg-[#4d48d2] px-4 py-2 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                  >
                    {saving ? "Saving…" : "Save changes"}
                  </button>
                </div>
              ) : (
                <p className="text-[12px] text-[#526079]">
                  Only workspace Owners can edit organisation profile details.
                </p>
              )}
            </form>
          </section>

          {/* Right card: Workspace overview */}
          <aside className="hm-kpi-card w-full shrink-0 rounded-[16px] p-[20px] lg:w-[300px]">
            <h2 className="text-[16px] font-bold text-[#18223a]">Workspace overview</h2>
            <p className="mt-1 text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
              {initialData.name || name || "WORKSPACE"}
            </p>
            <span className="mt-2.5 inline-flex rounded-full bg-[#dff5eb] px-2.5 py-0.5 text-[11px] font-semibold text-[#14533c]">
              Active workspace
            </span>

            <div className="mt-5 space-y-3 border-t border-[#eef2fa] pt-4 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526079]">Workspace owner</span>
                <span className="font-bold text-[#18223a]">{ownerName}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526079]">Team members</span>
                <span className="font-bold text-[#18223a]">
                  {seatsUsed} {seatsUsed === 1 ? "seat" : "seats"} in use
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#526079]">Default role</span>
                <span className="font-bold text-[#18223a]">Recruiter</span>
              </div>
            </div>
          </aside>
        </div>
      ) : activeTab === "security" ? (
        <section className="hm-kpi-card max-w-2xl space-y-4 rounded-[16px] p-[22px]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex size-[32px] items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
                <ShieldCheck className="size-[16px]" />
              </span>
              <div>
                <h2 className="text-[16px] font-bold text-[#18223a]">Security & MFA</h2>
                <p className="text-[12px] text-[#526079]">
                  Manage two-factor authentication, recovery codes, and active browser sessions.
                </p>
              </div>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                twoFactorEnabled
                  ? "bg-[#dff5eb] text-[#14533c]"
                  : "bg-[#fef3c7] text-[#92400e]"
              }`}
            >
              {twoFactorEnabled ? "MFA enabled" : "MFA pending"}
            </span>
          </div>
          <div className="flex flex-wrap gap-2 pt-2">
            <Link
              href="/settings/security"
              className="inline-flex items-center gap-1.5 rounded-[9px] bg-[#4d48d2] px-4 py-2 text-[13px] font-semibold text-white hover:opacity-95"
            >
              Open Security & MFA
              <ArrowRight className="size-3.5" />
            </Link>
            <Link
              href="/settings/audit-logs"
              className="inline-flex items-center rounded-[9px] border border-[#dde4f0] bg-white px-4 py-2 text-[13px] font-semibold text-[#18223a] hover:bg-[#f2f5fc]"
            >
              View audit logs
            </Link>
          </div>
        </section>
      ) : (
        <section className="hm-kpi-card max-w-2xl space-y-4 rounded-[16px] p-[22px]">
          <h2 className="text-[16px] font-bold text-[#18223a]">Workspace preferences</h2>
          <div className="space-y-3 text-[13px]">
            <div className="flex items-center justify-between border-b border-[#eef2fa] pb-3">
              <div>
                <p className="font-semibold text-[#18223a]">AI decision safety</p>
                <p className="text-[12px] text-[#526079]">
                  Require human review before publishing AI job drafts or sending outreach emails.
                </p>
              </div>
              <span className="rounded-full bg-[#dff5eb] px-2.5 py-0.5 text-[11px] font-semibold text-[#14533c]">
                Enforced
              </span>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-[#18223a]">Public career page</p>
                <p className="text-[12px] text-[#526079]">
                  Share open roles at /careers/{initialData.slug || slug || "your-org"}
                </p>
              </div>
              <Link
                href={`/careers/${initialData.slug || slug || ""}`}
                className="text-[12px] font-semibold text-[#4d48d2] hover:underline"
              >
                Preview →
              </Link>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
