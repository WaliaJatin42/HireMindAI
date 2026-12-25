"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

const navItems = [
  { href: "/jobs", label: "Jobs" },
  { href: "/candidates", label: "Candidates" },
  { href: "/pipeline", label: "Pipeline" },
  { href: "/onboarding", label: "Onboarding" },
  { href: "/settings/organization", label: "Organization" },
  { href: "/settings/team", label: "Team & Roles" },
  { href: "/settings/security", label: "Security & MFA" },
  { href: "/settings/audit-logs", label: "Audit Logs" },
];

export default function DashboardLayout({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const [orgs, setOrgs] = useState([]);
  const [activeOrgId, setActiveOrgId] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [switching, setSwitching] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadOrgs() {
      const response = await fetch("/api/organizations");
      if (response.status === 401) {
        router.push(`/sign-in?next=${encodeURIComponent(pathname)}`);
        return;
      }
      if (!response.ok) return;
      const json = await response.json();
      if (!active) return;
      setOrgs(json.data.organizations ?? []);
      setActiveOrgId(json.data.activeOrganizationId ?? "");
      setMfaRequired(Boolean(json.data.mfaRequired));
      setTwoFactorEnabled(Boolean(json.data.twoFactorEnabled));
    }
    loadOrgs();
    return () => {
      active = false;
    };
  }, [pathname, router]);

  async function onSwitchOrg(event) {
    const nextOrgId = event.target.value;
    if (!nextOrgId || nextOrgId === activeOrgId) return;
    setSwitching(true);
    try {
      const response = await fetch("/api/organizations/switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ organizationId: nextOrgId }),
      });
      if (response.ok) {
        setActiveOrgId(nextOrgId);
        router.refresh();
        window.location.reload();
      }
    } finally {
      setSwitching(false);
    }
  }

  async function onSignOut() {
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <div className="min-h-screen">
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-4">
            <Link href="/" className="text-lg font-semibold tracking-tight">
              HireMind AI
            </Link>
            {orgs.length > 0 ? (
              <select
                aria-label="Switch organization"
                value={activeOrgId}
                onChange={onSwitchOrg}
                disabled={switching}
                className="border-input bg-background h-9 rounded-md border px-3 text-sm"
              >
                {orgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name} ({org.role})
                  </option>
                ))}
              </select>
            ) : (
              <Badge variant="outline">No organization yet</Badge>
            )}
          </div>

          <Button variant="outline" size="sm" onClick={onSignOut}>
            Sign out
          </Button>
        </div>

        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-6 pb-3">
          {navItems.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {mfaRequired && !twoFactorEnabled && pathname !== "/settings/security" ? (
        <div className="border-b bg-amber-50 px-6 py-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
            <span>
              Multi-factor authentication (MFA) is required for your role before managing workspace
              data.
            </span>
            <Link href="/settings/security" className="font-medium underline">
              Set up MFA now
            </Link>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
    </div>
  );
}
