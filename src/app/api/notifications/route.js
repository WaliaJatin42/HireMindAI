import { apiError, apiSuccess, getRequestId } from "@/lib/api-response";
import { requirePermission } from "@/lib/auth-context";
import { db } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";

const EVENT_MAP = {
  "application.created": { title: "New application submitted", type: "application", href: "/pipeline" },
  "application.stage_changed": { title: "Application stage updated", type: "status", href: "/pipeline" },
  "candidate.created": { title: "Candidate added", type: "application", href: "/candidates" },
  "candidate.uploaded": { title: "Resume uploaded", type: "application", href: "/candidates" },
  "candidate.merged": { title: "Duplicate candidates merged", type: "status", href: "/candidates" },
  "candidate.deleted": { title: "Candidate deleted (privacy)", type: "security", href: "/candidates" },
  "job.created": { title: "New job draft created", type: "job", href: "/jobs" },
  "job.published": { title: "Job vacancy published", type: "job", href: "/jobs" },
  "job.closed": { title: "Job vacancy closed", type: "job", href: "/jobs" },
  "job.updated": { title: "Job details updated", type: "job", href: "/jobs" },
  "interview.scheduled": { title: "Interview scheduled", type: "interview", href: "/interviews" },
  "interview.rescheduled": { title: "Interview rescheduled", type: "interview", href: "/interviews" },
  "interview.cancelled": { title: "Interview cancelled", type: "interview", href: "/interviews" },
  "interview_feedback.submitted": { title: "Interview feedback added", type: "interview", href: "/interviews" },
  "interview_questions.generated": { title: "AI interview guide ready", type: "ai", href: "/interviews" },
  "billing.plan_changed": { title: "Subscription plan updated", type: "billing", href: "/settings/billing" },
  "billing.synced_stripe": { title: "Stripe payment synced", type: "billing", href: "/settings/billing" },
  "organization.created": { title: "Workspace created", type: "status", href: "/settings/organization" },
  "organization.updated": { title: "Organisation settings updated", type: "status", href: "/settings/organization" },
  "member.invited": { title: "Team invitation sent", type: "application", href: "/settings/team" },
  "member.joined": { title: "Team member joined", type: "status", href: "/settings/team" },
  "dashboard_insights.feedback": { title: "Insight feedback saved", type: "ai", href: "/dashboard" },
  "reports.exported_csv": { title: "Hiring report exported", type: "status", href: "/reports" },
};

/**
 * Returns the latest workspace notifications (audit events + delivered email notifications)
 * strictly scoped to the caller's verified organization.
 */
export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor } = await requirePermission(PERMISSIONS.ORG_READ, request.headers);
    const organizationId = actor.organizationId;

    const hasNotifDelegate = typeof db.notification?.findMany === "function";

    const [auditRows, notifRows] = await Promise.all([
      db.auditLog.findMany({
        where: { organizationId },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: { actor: { select: { name: true, email: true } } },
      }),
      hasNotifDelegate
        ? db.notification
            .findMany({
              where: { organizationId },
              orderBy: { createdAt: "desc" },
              take: 10,
              select: {
                id: true,
                subject: true,
                recipientEmail: true,
                status: true,
                createdAt: true,
              },
            })
            .catch(() => [])
        : Promise.resolve([]),
    ]);

    const items = [
      ...auditRows.map((event) => {
        const meta = event.metadata && typeof event.metadata === "object" ? event.metadata : {};
        const mapped = EVENT_MAP[event.action] || {
          title: String(event.action || "Workspace event")
            .replaceAll(".", " · ")
            .replaceAll("_", " "),
          type: "status",
          href: "/settings/audit-logs",
        };
        const actorLabel = event.actor?.name || event.actor?.email || "System";
        const detail = meta.title || meta.planCode || meta.toStage || actorLabel;
        return {
          id: `audit_${event.id}`,
          title: mapped.title,
          subtitle: detail === actorLabel ? actorLabel : `${detail} · ${actorLabel}`,
          type: mapped.type,
          href: mapped.href,
          createdAt: event.createdAt,
        };
      }),
      ...notifRows.map((n) => ({
        id: `notif_${n.id}`,
        title: n.subject,
        subtitle: `Sent to ${n.recipientEmail} (${String(n.status).toLowerCase()})`,
        type: "interview",
        href: "/interviews",
        createdAt: n.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 15);

    return apiSuccess({ notifications: items }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
