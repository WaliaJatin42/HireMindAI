"use client";

import {
  ChevronLeft,
  ChevronRight,
  MoreHorizontal,
  Plus,
  Search,
  User,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { PageLoader } from "@/components/ui/rise-loader";
import { useConfirm } from "@/components/ui/confirm-dialog";

const ROLE_OPTIONS = [
  { value: "OWNER", label: "Owner" },
  { value: "HR_ADMIN", label: "HR Admin" },
  { value: "RECRUITER", label: "Recruiter" },
  { value: "HIRING_MANAGER", label: "Hiring Manager" },
  { value: "INTERVIEWER", label: "Interviewer" },
];

const ROLE_LABEL_MAP = Object.fromEntries(ROLE_OPTIONS.map((r) => [r.value, r.label]));

const ACCESS_MATRIX = [
  {
    role: "Owner",
    access: "Company settings, team and billing",
    experience: "Workspace admin",
    tone: "lavender",
  },
  {
    role: "HR Admin",
    access: "Recruitment and recruiters",
    experience: "Recruitment admin",
    tone: "lavender",
  },
  {
    role: "Recruiter",
    access: "Jobs and candidates",
    experience: "Workspace",
    tone: "lavender",
  },
  {
    role: "Hiring Manager",
    access: "Shortlists and feedback",
    experience: "Limited workspace",
    tone: "lavender",
  },
  {
    role: "Interviewer",
    access: "Assigned interviews and feedback",
    experience: "Limited workspace",
    tone: "lavender",
  },
  {
    role: "Candidate",
    access: "Applications and status",
    experience: "Candidate portal",
    tone: "mint",
  },
  {
    role: "Super Admin",
    access: "Platform management",
    experience: "Separate admin area",
    tone: "mint",
  },
];

function getInviteStatus(inv) {
  if (inv.revokedAt) return "revoked";
  if (inv.acceptedAt) return "accepted";
  if (new Date(inv.expiresAt) <= new Date()) return "expired";
  return "pending";
}

function formatLastActive(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return "Today";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  const days = Math.max(2, Math.floor((now.getTime() - d.getTime()) / (1000 * 60 * 60 * 24)));
  if (days < 30) return `${days} days ago`;
  return d.toLocaleDateString();
}

const PAGE_SIZE = 6;

/**
 * Team + Roles and permissions screen matching Figma frames 14 & 15 and uploaded screenshots.
 */
export default function TeamSettingsPage() {
  const confirm = useConfirm();
  const [activeTab, setActiveTab] = useState("members"); // "members" | "invitations" | "roles"
  const [orgName, setOrgName] = useState("Workspace");
  const [members, setMembers] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [successMessage, setSuccessMessage] = useState("");

  // Filters & pagination
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);

  // Actions menu & invite modal
  const [openMenuId, setOpenMenuId] = useState("");
  const [inviteModalOpen, setInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("RECRUITER");
  const [inviting, setInviting] = useState(false);

  const loadData = useCallback(async () => {
    setErrorMessage("");
    try {
      const [orgRes, membersRes, invitesRes] = await Promise.all([
        fetch("/api/organizations/current"),
        fetch("/api/organizations/current/members"),
        fetch("/api/organizations/current/invitations"),
      ]);
      if (orgRes.ok) {
        const orgJson = await orgRes.json();
        setOrgName(orgJson.data.organization?.name || "Workspace");
      }
      const membersJson = await membersRes.json();
      if (!membersRes.ok) {
        setErrorMessage(membersJson.error?.message || "Could not load team members.");
        return;
      }
      setMembers(membersJson.data.members ?? []);

      if (invitesRes.ok) {
        const invitesJson = await invitesRes.json();
        setInvitations(invitesJson.data.invitations ?? []);
      } else {
        setInvitations([]);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const [orgRes, membersRes, invitesRes] = await Promise.all([
          fetch("/api/organizations/current"),
          fetch("/api/organizations/current/members"),
          fetch("/api/organizations/current/invitations"),
        ]);
        if (!active) return;
        if (orgRes.ok) {
          const orgJson = await orgRes.json();
          setOrgName(orgJson.data.organization?.name || "Workspace");
        }
        const membersJson = await membersRes.json();
        if (!membersRes.ok) {
          setErrorMessage(membersJson.error?.message || "Could not load team members.");
          return;
        }
        setMembers(membersJson.data.members ?? []);
        if (invitesRes.ok) {
          const invitesJson = await invitesRes.json();
          setInvitations(invitesJson.data.invitations ?? []);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    init();
    return () => {
      active = false;
    };
  }, []);

  async function onInvite(event) {
    event.preventDefault();
    if (!inviteEmail.trim()) return;
    setErrorMessage("");
    setSuccessMessage("");
    setInviting(true);
    try {
      const response = await fetch("/api/organizations/current/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      const json = await response.json();
      if (!response.ok) {
        setErrorMessage(json.error?.message || "Could not send invitation.");
        return;
      }
      setSuccessMessage(`Invitation sent to ${inviteEmail.trim()}.`);
      setInviteEmail("");
      setInviteRole("RECRUITER");
      setInviteModalOpen(false);
      await loadData();
    } finally {
      setInviting(false);
    }
  }

  async function onChangeRole(memberId, role) {
    setOpenMenuId("");
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/members/${memberId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not update role.");
      return;
    }
    setSuccessMessage("Member role updated.");
    await loadData();
  }

  async function onRemoveMember(memberId) {
    setOpenMenuId("");
    const ok = await confirm({
      title: "Remove team member?",
      description:
        "They will immediately lose access to this workspace and all company data.",
      confirmLabel: "Remove member",
      cancelLabel: "Cancel",
      variant: "destructive",
    });
    if (!ok) return;
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/members/${memberId}`, {
      method: "DELETE",
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not remove member.");
      return;
    }
    setSuccessMessage("Member removed from workspace.");
    await loadData();
  }

  async function onRevokeInvite(invitationId) {
    setOpenMenuId("");
    const ok = await confirm({
      title: "Revoke invitation?",
      description:
        "This single-use invitation link will immediately stop working.",
      confirmLabel: "Revoke invite",
      cancelLabel: "Keep invite",
      variant: "destructive",
    });
    if (!ok) return;
    setErrorMessage("");
    const response = await fetch(`/api/organizations/current/invitations/${invitationId}`, {
      method: "DELETE",
    });
    const json = await response.json();
    if (!response.ok) {
      setErrorMessage(json.error?.message || "Could not revoke invitation.");
      return;
    }
    setSuccessMessage("Invitation revoked.");
    await loadData();
  }

  // Unified roster rows (Active members + Pending invited teammates) matching Figma 14 · Team
  const pendingInvites = invitations.filter((inv) => getInviteStatus(inv) === "pending");
  const allRows = [
    ...members.map((m) => ({
      rowKey: `m_${m.id}`,
      kind: "member",
      id: m.id,
      name: m.user.name || m.user.email,
      email: m.user.email,
      role: m.role,
      status: "Active",
      lastActive: formatLastActive(m.updatedAt || m.createdAt),
    })),
    ...pendingInvites.map((inv) => ({
      rowKey: `i_${inv.id}`,
      kind: "invite",
      id: inv.id,
      name: inv.email.split("@")[0].replace(/[._-]+/g, " "),
      email: inv.email,
      role: inv.role,
      status: "Invited",
      lastActive: "—",
    })),
  ];

  const filteredRows = allRows.filter((row) => {
    if (roleFilter !== "ALL" && row.role !== roleFilter) return false;
    if (statusFilter !== "ALL" && row.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (q && !row.name.toLowerCase().includes(q) && !row.email.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pageRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const startIdx = filteredRows.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1;
  const endIdx = Math.min(filteredRows.length, safePage * PAGE_SIZE);

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Page header matching Figma 14 & 15 */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <p className="text-[10px] font-bold tracking-[0.06em] text-[#4d48d2] uppercase">
            ORGANISATION &nbsp;/&nbsp; {orgName}
          </p>
          <h1 className="text-[30px] leading-tight font-bold tracking-tight text-[#18223a]">
            {activeTab === "roles" ? "Roles and permissions" : "Team"}
          </h1>
          <p className="text-[13px] text-[#526079]">
            {activeTab === "roles"
              ? "Review what people can access before assigning a workspace role."
              : "Manage people, invitations and workspace access."}
          </p>
        </div>

        {activeTab !== "roles" ? (
          <button
            type="button"
            onClick={() => setInviteModalOpen(true)}
            className="flex items-center gap-[7px] rounded-[9px] bg-[#4d48d2] px-[14px] py-[9px] text-[13px] font-semibold text-white transition-opacity hover:opacity-95"
          >
            <Plus className="size-[15px]" />
            Invite teammate
          </button>
        ) : null}
      </header>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1.5">
        {[
          { key: "members", label: "Members" },
          { key: "invitations", label: "Invitations" },
          { key: "roles", label: "Roles and permissions" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveTab(tab.key);
              setOpenMenuId("");
            }}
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

      {errorMessage ? (
        <p className="rounded-[10px] bg-red-50 px-4 py-2.5 text-[12px] text-[#dc2626]">
          {errorMessage}
        </p>
      ) : null}
      {successMessage ? (
        <p className="rounded-[10px] bg-[#dff5eb] px-4 py-2.5 text-[12px] text-[#14533c]">
          {successMessage}
        </p>
      ) : null}

      {/* Invite teammate modal */}
      {inviteModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-[16px] border border-white bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[18px] font-bold text-[#18223a]">Invite teammate</h2>
              <button
                type="button"
                onClick={() => setInviteModalOpen(false)}
                className="rounded-md p-1 text-[#526079] hover:bg-[#f2f5fc]"
                aria-label="Close"
              >
                <X className="size-4" />
              </button>
            </div>
            <form onSubmit={onInvite} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="modal-invite-email"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Work email
                </label>
                <input
                  id="modal-invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="sam@northstar.studio"
                  className="h-[40px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="modal-invite-role"
                  className="block text-[12px] font-semibold text-[#18223a]"
                >
                  Workspace role
                </label>
                <select
                  id="modal-invite-role"
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value)}
                  className="h-[40px] w-full rounded-[9px] border border-[#dde4f0] bg-white px-3 text-[13px] text-[#18223a] focus:border-[#4d48d2] focus:outline-none"
                >
                  {ROLE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteModalOpen(false)}
                  className="rounded-[9px] border border-[#dde4f0] bg-white px-4 py-2 text-[13px] font-semibold text-[#18223a] hover:bg-[#f2f5fc]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="rounded-[9px] bg-[#4d48d2] px-4 py-2 text-[13px] font-semibold text-white hover:opacity-95 disabled:opacity-60"
                >
                  {inviting ? "Sending…" : "Send invitation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* TAB 1: MEMBERS (Image 1) */}
      {activeTab === "members" ? (
        <section className="hm-kpi-card rounded-[16px] p-[20px]">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <h2 className="text-[18px] font-bold text-[#18223a]">Workspace members</h2>
              <span className="rounded-full bg-[#eeedff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d48d2]">
                {allRows.length} {allRows.length === 1 ? "member" : "members"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex h-[34px] items-center gap-2 rounded-[8px] border border-[#dde4f0] bg-white px-2.5">
                <Search className="size-3.5 text-[#526079]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search members"
                  className="w-32 bg-transparent text-[12px] text-[#18223a] placeholder:text-[#526079] focus:outline-none sm:w-40"
                />
              </div>
              <select
                aria-label="Filter by role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value);
                  setPage(1);
                }}
                className="h-[34px] rounded-[8px] border border-[#dde4f0] bg-white px-2.5 text-[12px] font-medium text-[#18223a]"
              >
                <option value="ALL">All roles</option>
                {ROLE_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                className="h-[34px] rounded-[8px] border border-[#dde4f0] bg-white px-2.5 text-[12px] font-medium text-[#18223a]"
              >
                <option value="ALL">All statuses</option>
                <option value="Active">Active</option>
                <option value="Invited">Invited</option>
              </select>
            </div>
          </div>

          {loading ? (
            <PageLoader label="Loading team…" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left">
                <thead>
                  <tr className="border-b border-[#eef2fa] text-[11px] font-semibold text-[#526079]">
                    <th className="py-2.5 pr-4">Member ↕</th>
                    <th className="py-2.5 pr-4">Workspace role</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4">Last active ↕</th>
                    <th className="py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#eef2fa]">
                  {pageRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-[13px] text-[#526079]">
                        No members match your filters.
                      </td>
                    </tr>
                  ) : (
                    pageRows.map((row, idx) => {
                      const isMint = idx % 2 === 1;
                      return (
                        <tr key={row.rowKey} className="text-[13px]">
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-3">
                              <span
                                className={`flex size-[32px] shrink-0 items-center justify-center rounded-full ${
                                  isMint
                                    ? "bg-[#dff5eb] text-[#17634e]"
                                    : "bg-[#eeedff] text-[#4d48d2]"
                                }`}
                              >
                                <User className="size-[15px]" />
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#18223a] capitalize">
                                  {row.name}
                                </p>
                                <p className="truncate text-[11px] text-[#526079]">{row.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3 pr-4 font-semibold text-[#18223a]">
                            {ROLE_LABEL_MAP[row.role] || row.role}
                          </td>
                          <td className="py-3 pr-4">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                                row.status === "Active"
                                  ? "bg-[#dff5eb] text-[#14533c]"
                                  : "bg-[#fef3c7] text-[#92400e]"
                              }`}
                            >
                              {row.status}
                            </span>
                          </td>
                          <td className="py-3 pr-4 text-[12px] text-[#526079]">{row.lastActive}</td>
                          <td className="relative py-3 text-right">
                            <button
                              type="button"
                              aria-label={`Actions for ${row.email}`}
                              onClick={() =>
                                setOpenMenuId((prev) => (prev === row.rowKey ? "" : row.rowKey))
                              }
                              className="inline-flex size-8 items-center justify-center rounded-md text-[#526079] hover:bg-[#f2f5fc]"
                            >
                              <MoreHorizontal className="size-4" />
                            </button>

                            {openMenuId === row.rowKey ? (
                              <div className="absolute right-0 top-11 z-30 w-44 rounded-[10px] border border-[#dde4f0] bg-white p-1.5 text-left shadow-lg">
                                {row.kind === "member" ? (
                                  <>
                                    <p className="px-2 py-1 text-[10px] font-bold text-[#526079] uppercase">
                                      Change role
                                    </p>
                                    {ROLE_OPTIONS.map((opt) => (
                                      <button
                                        key={opt.value}
                                        type="button"
                                        onClick={() => onChangeRole(row.id, opt.value)}
                                        className={`flex w-full rounded-[6px] px-2 py-1.5 text-[12px] ${
                                          row.role === opt.value
                                            ? "bg-[#eeedff] font-semibold text-[#4d48d2]"
                                            : "text-[#18223a] hover:bg-[#f2f5fc]"
                                        }`}
                                      >
                                        {opt.label}
                                      </button>
                                    ))}
                                    <button
                                      type="button"
                                      onClick={() => onRemoveMember(row.id)}
                                      className="mt-1 flex w-full rounded-[6px] border-t border-[#eef2fa] px-2 py-1.5 text-[12px] font-medium text-[#dc2626] hover:bg-red-50"
                                    >
                                      Remove member
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => onRevokeInvite(row.id)}
                                    className="flex w-full rounded-[6px] px-2 py-1.5 text-[12px] font-medium text-[#dc2626] hover:bg-red-50"
                                  >
                                    Revoke invitation
                                  </button>
                                )}
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination footer */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#eef2fa] pt-3 text-[12px] text-[#526079]">
            <span>
              Showing {startIdx}–{endIdx} of {filteredRows.length} members
            </span>
            <div className="flex items-center gap-1 rounded-[8px] border border-[#dde4f0] bg-white px-1 py-0.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1 disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <span className="px-2 font-semibold text-[#18223a]">{safePage}</span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="p-1 disabled:opacity-40"
                aria-label="Next page"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* TAB 2: INVITATIONS */}
      {activeTab === "invitations" ? (
        <section className="hm-kpi-card rounded-[16px] p-[20px]">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-[18px] font-bold text-[#18223a]">Invitations</h2>
            <span className="rounded-full bg-[#eeedff] px-2.5 py-0.5 text-[11px] font-semibold text-[#4d48d2]">
              {invitations.length} total
            </span>
          </div>
          {invitations.length === 0 ? (
            <p className="py-6 text-[13px] text-[#526079]">
              No invitations sent yet. Click <strong>Invite teammate</strong> to add someone.
            </p>
          ) : (
            <div className="divide-y divide-[#eef2fa]">
              {invitations.map((inv) => {
                const status = getInviteStatus(inv);
                return (
                  <div
                    key={inv.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-[13px]"
                  >
                    <div>
                      <p className="font-semibold text-[#18223a]">{inv.email}</p>
                      <p className="text-[11px] text-[#526079]">
                        {ROLE_LABEL_MAP[inv.role] || inv.role} · expires{" "}
                        {new Date(inv.expiresAt).toLocaleString()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold capitalize ${
                          status === "pending"
                            ? "bg-[#fef3c7] text-[#92400e]"
                            : status === "accepted"
                              ? "bg-[#dff5eb] text-[#14533c]"
                              : "bg-[#f2f5fc] text-[#526079]"
                        }`}
                      >
                        {status}
                      </span>
                      {status === "pending" ? (
                        <button
                          type="button"
                          onClick={() => onRevokeInvite(inv.id)}
                          className="rounded-[8px] border border-[#dde4f0] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#dc2626] hover:bg-red-50"
                        >
                          Revoke
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: ROLES AND PERMISSIONS (Image 2) */}
      {activeTab === "roles" ? (
        <section className="hm-kpi-card rounded-[16px] p-[22px]">
          <div className="mb-4 space-y-1">
            <h2 className="text-[18px] font-bold text-[#18223a]">Workspace access</h2>
            <p className="text-[12px] text-[#526079]">
              Only navigation items allowed for a person’s role are shown.
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left">
              <thead>
                <tr className="border-b border-[#eef2fa] text-[11px] font-semibold text-[#526079]">
                  <th className="py-2.5 pr-4">Role</th>
                  <th className="py-2.5 pr-4">Main access</th>
                  <th className="py-2.5">Experience</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eef2fa] text-[13px]">
                {ACCESS_MATRIX.map((item) => (
                  <tr key={item.role}>
                    <td className="py-3.5 pr-4 font-bold text-[#18223a]">{item.role}</td>
                    <td className="py-3.5 pr-4 text-[#526079]">{item.access}</td>
                    <td className="py-3.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          item.tone === "mint"
                            ? "bg-[#dff5eb] text-[#14533c]"
                            : "bg-[#eeedff] text-[#4d48d2]"
                        }`}
                      >
                        {item.experience}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
