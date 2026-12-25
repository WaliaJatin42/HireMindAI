"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bell,
  Briefcase,
  Calendar,
  ChevronDown,
  CreditCard,
  FileText,
  LayoutGrid,
  LogOut,
  Plus,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PageLoader } from "@/components/ui/rise-loader";
import { ConfirmProvider, useConfirm } from "@/components/ui/confirm-dialog";
import { authClient } from "@/lib/auth-client";

const workspaceNav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutGrid },
  { href: "/jobs", label: "Jobs", icon: Briefcase },
  { href: "/candidates", label: "Candidates", icon: Users },
  { href: "/pipeline", label: "Applications", icon: FileText },
  { href: "/interviews", label: "Interviews", icon: Calendar },
  { href: "/assistant", label: "AI Assistant", icon: Sparkles },
  { href: "/reports", label: "Reports", icon: BarChart3 },
];

const organisationNav = [
  { href: "/settings/team", label: "Team", icon: Users },
  { href: "/settings/billing", label: "Billing", icon: CreditCard },
  { href: "/settings/organization", label: "Settings", icon: Settings },
];

const quickJumpItems = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/jobs", label: "Jobs" },
  { href: "/jobs/new", label: "Create new job" },
  { href: "/candidates", label: "Candidates" },
  { href: "/pipeline", label: "Applications pipeline" },
  { href: "/screening", label: "AI Resume Screening" },
  { href: "/interviews", label: "Interviews & AI Guide" },
  { href: "/assistant", label: "AI Assistant" },
  { href: "/reports", label: "Reports & Analytics" },
  { href: "/settings/team", label: "Team & Roles" },
  { href: "/settings/billing", label: "Billing & Plans" },
  { href: "/settings/security", label: "Security & MFA" },
  { href: "/settings/audit-logs", label: "Audit logs" },
];

/**
 * Exact workspace shell matching Figma 05 · Hiring dashboard (node 37:7) and uploaded screenshot.
 */
function DashboardShell({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const confirm = useConfirm();
  const searchInputRef = useRef(null);
  const searchBoxRef = useRef(null);
  const notifBoxRef = useRef(null);

  const [orgs, setOrgs] = useState([]);
  const [activeOrgId, setActiveOrgId] = useState("");
  const [currentUser, setCurrentUser] = useState({ name: "Account", email: "" });
  const [mfaRequired, setMfaRequired] = useState(false);
  const [twoFactorEnabled, setTwoFactorEnabled] = useState(true);
  const [switching, setSwitching] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [notifMenuOpen, setNotifMenuOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [clearedAt, setClearedAt] = useState(0);
  const [dismissedIds, setDismissedIds] = useState([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  // Keep sidebar/top bar completely static while showing a centered 2-second RiseLoader on route switches.
  const [settledPath, setSettledPath] = useState("__init__");
  const isRouteTransitioning = settledPath !== pathname;

  useEffect(() => {
    if (settledPath === pathname) return;
    const timer = setTimeout(() => {
      setSettledPath(pathname);
    }, 2000);
    return () => clearTimeout(timer);
  }, [pathname, settledPath]);

  // Load organizations & user profile ONCE for the persistent sidebar/top bar shell.
  // Never re-fetch on pathname changes so switching tabs only updates the main page area.
  useEffect(() => {
    let active = true;
    async function loadOrgs() {
      const response = await fetch("/api/organizations");
      if (response.status === 401) {
        router.push("/sign-in");
        return;
      }
      if (!response.ok) return;
      const json = await response.json();
      if (!active) return;
      setOrgs(json.data.organizations ?? []);
      setActiveOrgId(json.data.activeOrganizationId ?? "");
      setMfaRequired(Boolean(json.data.mfaRequired));
      setTwoFactorEnabled(Boolean(json.data.twoFactorEnabled));
      if (json.data.currentUser) {
        setCurrentUser(json.data.currentUser);
      }

      const orgId = json.data.activeOrganizationId;
      if (orgId) {
        try {
          const savedCleared = Number(localStorage.getItem(`hm_notif_cleared_${orgId}`) || "0");
          const savedDismissed = JSON.parse(
            localStorage.getItem(`hm_notif_dismissed_${orgId}`) || "[]",
          );
          if (active) {
            setClearedAt(Number.isFinite(savedCleared) ? savedCleared : 0);
            setDismissedIds(Array.isArray(savedDismissed) ? savedDismissed : []);
          }
        } catch {}

        const notifRes = await fetch("/api/notifications");
        if (notifRes.ok && active) {
          const notifJson = await notifRes.json();
          setNotifications(notifJson.data?.notifications ?? []);
        }
      }
    }
    loadOrgs();
    return () => {
      active = false;
    };
  }, [router]);

  useEffect(() => {
    function handleKeyDown(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        setSearchOpen(true);
      }
      if (event.key === "Escape") {
        setOrgMenuOpen(false);
        setProfileMenuOpen(false);
        setNotifMenuOpen(false);
        setSearchOpen(false);
      }
    }
    function handleClickOutside(event) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(event.target)) {
        setSearchOpen(false);
      }
      if (notifBoxRef.current && !notifBoxRef.current.contains(event.target)) {
        setNotifMenuOpen(false);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  async function onSwitchOrg(nextOrgId) {
    setOrgMenuOpen(false);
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
    setProfileMenuOpen(false);
    const ok = await confirm({
      title: "Sign out of HireMind AI?",
      description: "You will need to log in again to access your workspace.",
      confirmLabel: "Sign out",
      cancelLabel: "Stay signed in",
      variant: "default",
    });
    if (!ok) return;
    await authClient.signOut();
    router.push("/sign-in");
    router.refresh();
  }

  function onSearchSubmit(event) {
    event.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    setSearchOpen(false);
    router.push(`/candidates?q=${encodeURIComponent(q)}`);
  }

  function formatNotifTime(iso) {
    const date = new Date(iso);
    const diffMs = Date.now() - date.getTime();
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "Just now";
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    return date.toLocaleDateString([], { month: "short", day: "numeric" });
  }

  function onDismissNotification(id) {
    setDismissedIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      if (activeOrgId) {
        try {
          localStorage.setItem(`hm_notif_dismissed_${activeOrgId}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  }

  function onClearAllNotifications() {
    const nowTs = Date.now();
    setClearedAt(nowTs);
    if (activeOrgId) {
      try {
        localStorage.setItem(`hm_notif_cleared_${activeOrgId}`, String(nowTs));
        localStorage.setItem(`hm_notif_dismissed_${activeOrgId}`, "[]");
      } catch {}
    }
    setDismissedIds([]);
  }

  const visibleNotifications = notifications.filter(
    (n) =>
      new Date(n.createdAt).getTime() > clearedAt && !dismissedIds.includes(n.id),
  );
  const unreadCount = visibleNotifications.length;

  const activeOrg = orgs.find((o) => o.id === activeOrgId) || orgs[0] || null;

  const filteredQuickJump = searchQuery.trim()
    ? quickJumpItems.filter((item) =>
        item.label.toLowerCase().includes(searchQuery.trim().toLowerCase()),
      )
    : quickJumpItems.slice(0, 7);

  const renderLink = (item) => {
    const Icon = item.icon;
    const isActive =
      pathname === item.href ||
      (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`)) ||
      (item.href === "/pipeline" && pathname.startsWith("/screening")) ||
      (item.href === "/settings/organization" &&
        (pathname.startsWith("/settings/security") ||
          pathname.startsWith("/settings/audit-logs")));
    return (
      <Link
        key={item.href}
        href={item.href}
        className={`flex items-center gap-[10px] rounded-[8px] px-[10px] py-[9px] text-[13px] transition-colors ${
          isActive
            ? "bg-[#eeedff] font-bold text-[#4d48d2]"
            : "font-medium text-[#526079] hover:bg-white/70 hover:text-[#18223a]"
        }`}
      >
        <Icon className="size-[16px] shrink-0" strokeWidth={isActive ? 2.2 : 1.75} />
        <span className="truncate">{item.label}</span>
      </Link>
    );
  };

  return (
    <div className="hm-dashboard-canvas flex min-h-screen flex-col md:flex-row">
      {/* Sidebar — 224px frosted glass matching screenshot exactly */}
      <aside className="hm-sidebar flex w-full shrink-0 flex-col gap-[16px] border-b p-[18px] md:min-h-screen md:w-[224px] md:border-r md:border-b-0">
        <div className="flex items-center justify-between gap-2">
          <Link href="/dashboard" className="flex items-center gap-[9px]">
            <span className="flex size-[34px] shrink-0 items-center justify-center rounded-[9px] bg-[#4d48d2] shadow-sm">
              <Image
                src="/figma/hiremind-logo-mark.svg"
                alt=""
                width={16}
                height={16}
                unoptimized
                priority
              />
            </span>
            <span className="text-[19px] font-bold tracking-tight text-[#18223a]">
              HireMind AI
            </span>
          </Link>
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out"
            className="flex size-8 items-center justify-center rounded-lg text-[#526079] hover:bg-white/70 md:hidden"
          >
            <LogOut className="size-4" />
          </button>
        </div>

        <nav className="flex gap-1 overflow-x-auto pb-1 md:flex-col md:gap-[4px] md:overflow-visible">
          <p className="hidden px-[10px] py-[7px] text-[10px] font-bold tracking-[0.06em] text-[#526079] uppercase md:block">
            WORKSPACE
          </p>
          {workspaceNav.map(renderLink)}

          <p className="hidden px-[10px] pt-[12px] pb-[6px] text-[10px] font-bold tracking-[0.06em] text-[#526079] uppercase md:block">
            ORGANISATION
          </p>
          {organisationNav.map(renderLink)}
        </nav>

        {/* Sits directly under Settings matching Figma 37:338 & uploaded screenshot */}
        <div className="hm-tips-card hidden flex-col gap-[6px] rounded-[14px] p-[12px] md:flex">
          <p className="text-[12px] font-bold text-[#4d48d2]">✦ Human-led hiring</p>
          <p className="text-[11px] text-[#526079]">AI assists. Your team decides.</p>
        </div>
      </aside>

      {/* Workspace column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar — 68px frosted glass matching screenshot (z-50 so dropdowns always float above page banners) */}
        <header className="hm-topbar sticky top-0 z-50 flex h-[68px] shrink-0 items-center gap-3 border-b px-4 md:px-[26px]">
          <div className="relative">
            <button
              type="button"
              disabled={switching}
              onClick={() => {
                setOrgMenuOpen((prev) => !prev);
                setProfileMenuOpen(false);
                setSearchOpen(false);
              }}
              className="flex items-center gap-[8px] rounded-[9px] px-1.5 py-1 transition-colors hover:bg-white/70"
            >
              <span className="flex size-[28px] shrink-0 items-center justify-center rounded-[9px] bg-[#dff5eb] text-[#17634e]">
                <Briefcase className="size-[15px]" />
              </span>
              <span className="max-w-[180px] truncate text-[13px] font-semibold text-[#18223a]">
                {activeOrg ? activeOrg.name : "Create organization"}
              </span>
              <ChevronDown className="size-[14px] text-[#526079]" />
            </button>

            {orgMenuOpen ? (
              <div className="absolute left-0 top-11 z-50 w-60 rounded-[12px] border border-[#dde4f0] bg-white p-1.5 shadow-lg">
                {orgs.map((org) => (
                  <button
                    key={org.id}
                    type="button"
                    onClick={() => onSwitchOrg(org.id)}
                    className={`flex w-full items-center justify-between rounded-[8px] px-2.5 py-2 text-left text-[12px] ${
                      org.id === activeOrgId
                        ? "bg-[#eeedff] font-semibold text-[#4d48d2]"
                        : "text-[#18223a] hover:bg-[#f2f5fc]"
                    }`}
                  >
                    <span className="truncate">{org.name}</span>
                    <span className="ml-2 text-[10px] uppercase text-[#526079]">{org.role}</span>
                  </button>
                ))}
                <Link
                  href="/onboarding?new=1"
                  onClick={() => setOrgMenuOpen(false)}
                  className="mt-1 flex w-full items-center gap-1.5 rounded-[8px] border-t border-[#eef2fa] px-2.5 py-2 text-[12px] font-medium text-[#4d48d2] hover:bg-[#f2f5fc]"
                >
                  <Plus className="size-3.5" />
                  Create new organisation
                </Link>
              </div>
            ) : null}
          </div>

          <div className="flex-1" />

          {/* Global search + quick jump */}
          <div ref={searchBoxRef} className="relative hidden sm:block">
            <form
              onSubmit={onSearchSubmit}
              className="flex h-[36px] w-[250px] items-center gap-[8px] rounded-[8px] border border-[#dde4f0] bg-white/65 px-[12px]"
            >
              <Search className="size-[15px] shrink-0 text-[#526079]" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onFocus={() => setSearchOpen(true)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="Search anything…"
                className="w-full bg-transparent text-[12px] text-[#18223a] placeholder:text-[#526079] focus:outline-none"
              />
              <span className="shrink-0 text-[11px] font-semibold text-[#526079]">⌘ K</span>
            </form>

            {searchOpen ? (
              <div className="absolute right-0 top-11 z-50 w-64 rounded-[12px] border border-[#dde4f0] bg-white p-1.5 shadow-lg">
                <p className="px-2.5 py-1 text-[10px] font-bold tracking-wider text-[#526079] uppercase">
                  Quick jump
                </p>
                {filteredQuickJump.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setSearchOpen(false)}
                    className="flex rounded-[8px] px-2.5 py-1.5 text-[12px] text-[#18223a] hover:bg-[#f2f5fc]"
                  >
                    {item.label}
                  </Link>
                ))}
                {searchQuery.trim() ? (
                  <button
                    type="button"
                    onClick={onSearchSubmit}
                    className="mt-1 flex w-full items-center gap-1.5 rounded-[8px] border-t border-[#eef2fa] px-2.5 py-2 text-left text-[12px] font-semibold text-[#4d48d2] hover:bg-[#f2f5fc]"
                  >
                    <Search className="size-3.5" />
                    Search candidates for “{searchQuery.trim()}”
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Notification bell + dropdown */}
          <div ref={notifBoxRef} className="relative">
            <button
              type="button"
              aria-label={`Notifications (${unreadCount} new)`}
              onClick={() => {
                setNotifMenuOpen((prev) => !prev);
                setOrgMenuOpen(false);
                setProfileMenuOpen(false);
                setSearchOpen(false);
              }}
              className="relative flex h-[36px] w-[38px] shrink-0 items-center justify-center rounded-[9px] border border-[#dde4f0] bg-white/90 text-[#18223a] transition-colors hover:bg-white"
            >
              <Bell className="size-[15px]" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#4d48d2] px-1 text-[10px] font-bold leading-none text-white shadow-xs">
                  {unreadCount > 99 ? "99+" : unreadCount}
                </span>
              ) : null}
            </button>

            {notifMenuOpen ? (
              <div className="absolute right-0 top-11 z-50 w-[340px] rounded-[14px] border border-[#dde4f0] bg-white shadow-[0_16px_44px_rgba(24,34,58,0.14)] sm:w-[370px]">
                <div className="flex items-center justify-between border-b border-[#eef2fa] px-4 py-3">
                  <div className="flex items-center gap-2">
                    <h3 className="text-[14px] font-bold text-[#18223a]">Notifications</h3>
                    <span className="rounded-full bg-[#eeedff] px-2 py-0.5 text-[10px] font-bold text-[#4d48d2]">
                      {unreadCount} new
                    </span>
                  </div>
                  {unreadCount > 0 ? (
                    <button
                      type="button"
                      onClick={onClearAllNotifications}
                      className="flex items-center gap-1 rounded-[6px] px-2 py-1 text-[11px] font-semibold text-[#526079] transition-colors hover:bg-[#f2f5fc] hover:text-[#dc2626]"
                    >
                      <Trash2 className="size-3" />
                      Clear all
                    </button>
                  ) : null}
                </div>

                {visibleNotifications.length === 0 ? (
                  <div className="px-4 py-10 text-center">
                    <p className="text-[13px] font-semibold text-[#18223a]">All caught up!</p>
                    <p className="mt-1 text-[11px] text-[#526079]">
                      No new notifications right now.
                    </p>
                  </div>
                ) : (
                  <div className="max-h-[380px] divide-y divide-[#eef2fa] overflow-y-auto">
                    {visibleNotifications.map((item) => {
                      const isMint = item.type === "billing" || item.type === "interview";
                      return (
                        <div
                          key={item.id}
                          className="group flex items-start gap-2.5 px-4 py-3 transition-colors hover:bg-[#f6f8fc]"
                        >
                          <span
                            className={`mt-0.5 flex size-[28px] shrink-0 items-center justify-center rounded-[8px] ${
                              isMint
                                ? "bg-[#dff5eb] text-[#17634e]"
                                : "bg-[#eeedff] text-[#4d48d2]"
                            }`}
                          >
                            {item.type === "interview" ? (
                              <Calendar className="size-[13px]" />
                            ) : item.type === "billing" ? (
                              <CreditCard className="size-[13px]" />
                            ) : item.type === "job" ? (
                              <Briefcase className="size-[13px]" />
                            ) : item.type === "ai" ? (
                              <Sparkles className="size-[13px]" />
                            ) : (
                              <FileText className="size-[13px]" />
                            )}
                          </span>
                          <Link
                            href={item.href || "/settings/audit-logs"}
                            onClick={() => {
                              onDismissNotification(item.id);
                              setNotifMenuOpen(false);
                            }}
                            className="min-w-0 flex-1"
                          >
                            <p className="truncate text-[12px] font-semibold text-[#18223a]">
                              {item.title}
                            </p>
                            <p className="truncate text-[11px] text-[#526079]">{item.subtitle}</p>
                            <p className="mt-0.5 text-[10px] font-medium text-[#8b98ae]">
                              {formatNotifTime(item.createdAt)}
                            </p>
                          </Link>
                          <button
                            type="button"
                            aria-label="Dismiss notification"
                            onClick={() => onDismissNotification(item.id)}
                            className="rounded p-1 text-[#8b98ae] opacity-60 transition-opacity hover:bg-[#eef2fa] hover:text-[#18223a] group-hover:opacity-100"
                          >
                            <X className="size-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="border-t border-[#eef2fa] px-4 py-2.5 text-center">
                  <Link
                    href="/settings/audit-logs"
                    onClick={() => setNotifMenuOpen(false)}
                    className="text-[12px] font-semibold text-[#4d48d2] hover:underline"
                  >
                    View all activity &nbsp;→
                  </Link>
                </div>
              </div>
            ) : null}
          </div>

          {/* Profile menu */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen((prev) => !prev);
                setOrgMenuOpen(false);
                setSearchOpen(false);
              }}
              className="flex items-center gap-[8px] rounded-[9px] px-1.5 py-1 transition-colors hover:bg-white/70"
            >
              <span className="flex size-[30px] shrink-0 items-center justify-center rounded-[9px] bg-[#eeedff] text-[#4d48d2]">
                <Users className="size-[15px]" />
              </span>
              <span className="hidden max-w-[140px] truncate text-[12px] font-semibold text-[#18223a] sm:inline">
                {currentUser.name}
              </span>
              <ChevronDown className="hidden size-[13px] text-[#526079] sm:inline" />
            </button>

            {profileMenuOpen ? (
              <div className="absolute right-0 top-11 z-50 w-52 rounded-[12px] border border-[#dde4f0] bg-white p-1.5 shadow-lg">
                <div className="border-b border-[#eef2fa] px-2.5 py-2">
                  <p className="truncate text-[12px] font-semibold text-[#18223a]">
                    {currentUser.name}
                  </p>
                  {currentUser.email ? (
                    <p className="truncate text-[11px] text-[#526079]">{currentUser.email}</p>
                  ) : null}
                </div>
                <Link
                  href="/screening"
                  onClick={() => setProfileMenuOpen(false)}
                  className="mt-1 flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12px] text-[#18223a] hover:bg-[#f2f5fc]"
                >
                  <Sparkles className="size-3.5 text-[#526079]" />
                  AI Resume Screening
                </Link>
                <Link
                  href="/settings/security"
                  onClick={() => setProfileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12px] text-[#18223a] hover:bg-[#f2f5fc]"
                >
                  <ShieldCheck className="size-3.5 text-[#526079]" />
                  Security & MFA
                </Link>
                <Link
                  href="/settings/audit-logs"
                  onClick={() => setProfileMenuOpen(false)}
                  className="flex items-center gap-2 rounded-[8px] px-2.5 py-2 text-[12px] text-[#18223a] hover:bg-[#f2f5fc]"
                >
                  <ScrollText className="size-3.5 text-[#526079]" />
                  Audit logs
                </Link>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="mt-1 flex w-full items-center gap-2 rounded-[8px] border-t border-[#eef2fa] px-2.5 py-2 text-left text-[12px] text-[#dc2626] hover:bg-red-50"
                >
                  <LogOut className="size-3.5" />
                  Sign out
                </button>
              </div>
            ) : null}
          </div>
        </header>

        {mfaRequired && !twoFactorEnabled && pathname !== "/settings/security" ? (
          <div className="border-b border-amber-200 bg-amber-50/90 px-6 py-2.5 text-sm text-amber-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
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

        <main className="flex w-full flex-1 flex-col p-5 md:p-[28px]">
          {isRouteTransitioning ? <PageLoader label="Loading…" /> : null}
          <div className={isRouteTransitioning ? "hidden" : "flex flex-1 flex-col"}>
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }) {
  return (
    <ConfirmProvider>
      <DashboardShell>{children}</DashboardShell>
    </ConfirmProvider>
  );
}
