"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  Briefcase,
  CalendarClock,
  ClipboardCheck,
  Columns3,
  CreditCard,
  LayoutDashboard,
  LogOut,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  UserCheck,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";

const primaryNav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/candidates", label: "Candidates", icon: Users },
  { href: "/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/screening", label: "AI Screening", icon: Sparkles },
  { href: "/interviews", label: "Interviews", icon: CalendarClock },
  { href: "/assistant", label: "AI Assistant", icon: Bot },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];

const settingsNav = [
  { href: "/onboarding", label: "New org", icon: ClipboardCheck },
  { href: "/settings/team", label: "Team & Roles", icon: UserCheck },
  { href: "/settings/organization", label: "Organisation", icon: Settings },
  { href: "/settings/billing", label: "Billing", icon: CreditCard },
  { href: "/settings/security", label: "Security & MFA", icon: ShieldCheck },
  { href: "/settings/audit-logs", label: "Audit Logs", icon: ScrollText },
];

/**
 * Workspace sidebar shell matching Figma frames 05, 14–16 (`224px` Sidebar + Workspace).
 */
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

  const renderLink = (item) => {
    const Icon = item.icon;
    const isActive =
      pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
          isActive
            ? "bg-accent text-accent-foreground"
            : "text-muted-foreground hover:bg-secondary hover:text-foreground"
        }`}
      >
        <Icon className="size-4 shrink-0" />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="flex min-h-screen flex-col md:flex-row">
      {/* Sidebar — 224px on desktop matching Figma */}
      <aside className="hm-glass border-border flex w-full shrink-0 flex-col border-b md:min-h-screen md:w-56 md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2 px-4 py-4">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="bg-primary text-primary-foreground flex size-7 items-center justify-center rounded-lg text-xs font-semibold shadow-sm">
              H
            </span>
            <span className="text-foreground text-sm font-semibold tracking-tight">
              HireMind AI
            </span>
          </Link>
          <Button
            variant="ghost"
            size="icon"
            className="size-8 md:hidden"
            onClick={onSignOut}
            aria-label="Sign out"
          >
            <LogOut className="size-4" />
          </Button>
        </div>

        <div className="px-3 pb-3">
          {orgs.length > 0 ? (
            <select
              aria-label="Switch organization"
              value={activeOrgId}
              onChange={onSwitchOrg}
              disabled={switching}
              className="border-input bg-card h-9 w-full rounded-lg border px-2.5 text-xs font-medium"
            >
              {orgs.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name} ({org.role})
                </option>
              ))}
            </select>
          ) : (
            <Badge variant="outline" className="w-full justify-center">
              No organization yet
            </Badge>
          )}
        </div>

        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible">
          <p className="text-muted-foreground hidden px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wider uppercase md:block">
            Workspace
          </p>
          {primaryNav.map(renderLink)}

          <p className="text-muted-foreground hidden px-3 pt-5 pb-1 text-[11px] font-semibold tracking-wider uppercase md:block">
            Administration
          </p>
          {settingsNav.map(renderLink)}
        </nav>

        <div className="border-border hidden border-t p-3 md:block">
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground w-full justify-start gap-2"
            onClick={onSignOut}
          >
            <LogOut className="size-4" />
            Sign out
          </Button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        {mfaRequired && !twoFactorEnabled && pathname !== "/settings/security" ? (
          <div className="border-b border-amber-200 bg-amber-50/90 px-6 py-2.5 text-sm text-amber-950">
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
              <span>
                Multi-factor authentication (MFA) is required for your role before managing
                workspace data.
              </span>
              <Link href="/settings/security" className="font-semibold underline">
                Set up MFA now
              </Link>
            </div>
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
      </div>
    </div>
  );
}
