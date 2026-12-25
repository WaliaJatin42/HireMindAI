import { apiError, apiSuccess, AppError, getRequestId } from "@/lib/api-response";
import { getRequestMetadata } from "@/lib/audit";
import { requirePermission } from "@/lib/auth-context";
import { sendInvitationEmail } from "@/lib/email";
import { createInvitationToken } from "@/lib/invitations";
import { canInviteRole, PERMISSIONS } from "@/lib/permissions";
import { inviteMemberSchema } from "@/features/organizations/schemas/org-schemas";

export async function GET(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { tenantDb } = await requirePermission(PERMISSIONS.INVITATIONS_MANAGE, request.headers);
    const invitations = await tenantDb.invitations.list();
    return apiSuccess({ invitations }, 200, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}

export async function POST(request) {
  const requestId = getRequestId(request.headers);
  try {
    const { actor, tenantDb } = await requirePermission(
      PERMISSIONS.INVITATIONS_MANAGE,
      request.headers,
    );
    const body = inviteMemberSchema.parse(await request.json());

    if (!canInviteRole(actor.orgRole, body.role)) {
      throw new AppError("FORBIDDEN", "You cannot invite members with this role.", 403);
    }

    const { token, tokenHash, expiresAt } = createInvitationToken();
    const invitation = await tenantDb.invitations.create({
      email: body.email,
      role: body.role,
      tokenHash,
      invitedById: actor.userId,
      expiresAt,
    });

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
    const inviteUrl = `${baseUrl.replace(/\/$/, "")}/invite/${encodeURIComponent(token)}`;

    await sendInvitationEmail({
      to: body.email,
      orgName: actor.organization?.name ?? "your team",
      role: body.role,
      inviterName: actor.user.name,
      inviteUrl,
      expiresAt,
    });

    const { ipAddress, userAgent } = getRequestMetadata(request.headers);
    await tenantDb.auditLogs.record({
      action: "invitation.created",
      targetType: "invitation",
      targetId: invitation.id,
      metadata: { email: body.email, role: body.role, expiresAt: expiresAt.toISOString() },
      ipAddress,
      userAgent,
    });

    return apiSuccess({ invitation }, 201, requestId);
  } catch (error) {
    return apiError(error, requestId);
  }
}
