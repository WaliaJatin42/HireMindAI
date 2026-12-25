import "server-only";
import { Resend } from "resend";
import { getEnv, requireEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

let resendClient = null;

export function getResend() {
  if (!resendClient) {
    resendClient = new Resend(requireEnv("RESEND_API_KEY"));
  }
  return resendClient;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export async function sendEmail({ to, subject, html, text, devMeta }) {
  const env = getEnv();

  // Allow local development & CI tests without Resend configured.
  if (!env.RESEND_API_KEY) {
    if (env.APP_ENV === "development" || env.NODE_ENV === "test") {
      logger.info(
        { to, subject, ...devMeta },
        "RESEND_API_KEY not configured; skipped sending email in development",
      );
      return { id: "dev-skipped", skipped: true };
    }
    throw new Error("Missing required environment variable: RESEND_API_KEY");
  }

  const result = await getResend().emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    html,
    text,
  });

  if (result?.error) {
    logger.error(
      { to, subject, from: env.EMAIL_FROM, error: result.error },
      "Resend failed to send email",
    );
    throw new Error(result.error.message || "Email provider rejected the message.");
  }

  return result;
}

export async function sendVerificationEmail({ to, name, url }) {
  const safeName = escapeHtml(name || "there");
  const safeUrl = escapeHtml(url);
  return sendEmail({
    to,
    subject: "Verify your HireMind AI email",
    text: `Hi ${name || "there"},\n\nVerify your email address by opening:\n${url}\n\nIf you did not create an account, you can ignore this email.`,
    html: `<p>Hi ${safeName},</p><p>Verify your email address by clicking the link below:</p><p><a href="${safeUrl}">Verify email address</a></p><p>If you did not create an account, you can ignore this email.</p>`,
    devMeta: { emailType: "verification", url },
  });
}

export async function sendPasswordResetEmail({ to, name, url }) {
  const safeName = escapeHtml(name || "there");
  const safeUrl = escapeHtml(url);
  return sendEmail({
    to,
    subject: "Reset your HireMind AI password",
    text: `Hi ${name || "there"},\n\nReset your password by opening:\n${url}\n\nIf you did not request a password reset, you can ignore this email.`,
    html: `<p>Hi ${safeName},</p><p>Reset your password by clicking the link below:</p><p><a href="${safeUrl}">Reset password</a></p><p>If you did not request a password reset, you can ignore this email.</p>`,
    devMeta: { emailType: "password_reset", url },
  });
}

export async function sendInvitationEmail({ to, orgName, role, inviterName, inviteUrl, expiresAt }) {
  const safeOrg = escapeHtml(orgName);
  const safeRole = escapeHtml(role);
  const safeInviter = escapeHtml(inviterName || "A teammate");
  const safeUrl = escapeHtml(inviteUrl);
  const expiresLabel = expiresAt.toUTCString();

  return sendEmail({
    to,
    subject: `You're invited to join ${orgName} on HireMind AI`,
    text: `${inviterName || "A teammate"} invited you to join ${orgName} as ${role}.\n\nAccept your single-use invitation before ${expiresLabel}:\n${inviteUrl}\n`,
    html: `<p>${safeInviter} invited you to join <strong>${safeOrg}</strong> as <strong>${safeRole}</strong>.</p><p><a href="${safeUrl}">Accept invitation</a></p><p>This single-use link expires on ${escapeHtml(expiresLabel)}.</p>`,
    devMeta: { emailType: "invitation", orgName, role, inviteUrl },
  });
}

export async function sendApplicationConfirmationEmail({
  to,
  candidateName,
  orgName,
  jobTitle,
  trackingUrl,
}) {
  const safeName = escapeHtml(candidateName || "there");
  const safeOrg = escapeHtml(orgName);
  const safeJob = escapeHtml(jobTitle);
  const safeUrl = escapeHtml(trackingUrl);

  return sendEmail({
    to,
    subject: `Application received: ${jobTitle} at ${orgName}`,
    text: `Hi ${candidateName || "there"},\n\nThank you for applying for ${jobTitle} at ${orgName}.\n\nTrack your application status anytime:\n${trackingUrl}\n`,
    html: `<p>Hi ${safeName},</p><p>Thank you for applying for <strong>${safeJob}</strong> at <strong>${safeOrg}</strong>.</p><p><a href="${safeUrl}">Track your application status</a></p><p>Keep this link private — anyone with it can view your application stage.</p>`,
    devMeta: { emailType: "application_confirmation", orgName, jobTitle, trackingUrl },
  });
}

export async function sendInterviewEmail({
  to,
  recipientName,
  eventType = "scheduled",
  jobTitle,
  orgName,
  scheduledLabel,
  timezone,
  meetingUrl,
}) {
  const labels = {
    scheduled: "Interview scheduled",
    rescheduled: "Interview rescheduled",
    cancelled: "Interview cancelled",
    feedback_request: "Interview feedback requested",
  };
  const prefix = labels[eventType] || "Interview update";
  const safeName = escapeHtml(recipientName || "there");
  const safeJob = escapeHtml(jobTitle);
  const safeOrg = escapeHtml(orgName);
  const safeWhen = escapeHtml(`${scheduledLabel} (${timezone})`);
  const safeMeeting = meetingUrl ? escapeHtml(meetingUrl) : "";

  const textLines = [
    `Hi ${recipientName || "there"},`,
    "",
    `${prefix}: ${jobTitle} at ${orgName}.`,
    `When: ${scheduledLabel} (${timezone})`,
  ];
  if (meetingUrl && eventType !== "cancelled") {
    textLines.push(`Meeting link: ${meetingUrl}`);
  }

  return sendEmail({
    to,
    subject: `${prefix}: ${jobTitle} · ${orgName}`,
    text: textLines.join("\n"),
    html: `<p>Hi ${safeName},</p><p><strong>${escapeHtml(prefix)}</strong> for <strong>${safeJob}</strong> at <strong>${safeOrg}</strong>.</p><p>When: ${safeWhen}</p>${
      safeMeeting && eventType !== "cancelled"
        ? `<p>Meeting link: <a href="${safeMeeting}">${safeMeeting}</a></p>`
        : ""
    }`,
    devMeta: { emailType: `interview_${eventType}`, jobTitle, orgName, scheduledLabel, timezone },
  });
}
