import "server-only";
import { Resend } from "resend";
import { getEnv, requireEnv } from "@/lib/env";

let resendClient = null;

export function getResend() {
  if (!resendClient) {
    resendClient = new Resend(requireEnv("RESEND_API_KEY"));
  }
  return resendClient;
}

export async function sendEmail({ to, subject, html, text }) {
  const from = getEnv().EMAIL_FROM;
  return getResend().emails.send({
    from,
    to,
    subject,
    html,
    text,
  });
}
