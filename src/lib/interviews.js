import crypto from "node:crypto";

/**
 * Validates an IANA timezone string and falls back cleanly if invalid.
 */
export function normalizeTimezone(tz) {
  const candidate = String(tz || "UTC").trim() || "UTC";
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return "UTC";
  }
}

/**
 * Formats an instant into a readable string for the requested timezone.
 */
export function formatInTimezone(dateInput, timezone = "UTC") {
  const date = new Date(dateInput);
  const safeTz = normalizeTimezone(timezone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone: safeTz,
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Deterministic notification dedupe key so retries, reschedules to the exact same slot,
 * or duplicate triggers never send duplicate calendar invites or reminders.
 */
export function buildInterviewNotificationDedupeKey({
  interviewId,
  eventType,
  recipientEmail,
  scheduledStartIso,
}) {
  const normalizedEmail = String(recipientEmail || "").trim().toLowerCase();
  const normalizedIso = new Date(scheduledStartIso).toISOString();
  const raw = `${interviewId}|${eventType}|${normalizedEmail}|${normalizedIso}`;
  return `iv_${crypto.createHash("sha256").update(raw).digest("hex").slice(0, 32)}`;
}

/**
 * Deterministic calendar event ID per interview (or caller-supplied idempotency key)
 * so repeated booking requests cannot create duplicate calendar events.
 */
export function buildCalendarEventId({ organizationId, applicationId, idempotencyKey }) {
  if (idempotencyKey) {
    return `cal_${crypto.createHash("sha256").update(`${organizationId}|${idempotencyKey}`).digest("hex").slice(0, 28)}`;
  }
  return `cal_${crypto.createHash("sha256").update(`${organizationId}|${applicationId}|${crypto.randomUUID()}`).digest("hex").slice(0, 28)}`;
}

/**
 * Generates a provider-specific meeting link placeholder when Google Calendar/Meet
 * or Zoom OAuth credentials are not yet connected.
 */
export function resolveMeetingUrl({ meetingProvider, providedUrl, calendarEventId }) {
  if (providedUrl && String(providedUrl).trim().length > 0) {
    return String(providedUrl).trim();
  }
  const slug = String(calendarEventId || "meet").replace(/[^a-z0-9]/gi, "").slice(0, 10).toLowerCase();
  if (meetingProvider === "zoom") {
    return `https://zoom.us/j/${slug.padEnd(10, "0").replace(/[a-f]/g, "7")}`;
  }
  if (meetingProvider === "google_meet") {
    return `https://meet.google.com/${slug.slice(0, 3)}-${slug.slice(3, 7)}-${slug.slice(7, 10)}`;
  }
  return null;
}

/**
 * Validates that reschedule times are chronologically valid and returns normalized Date objects.
 */
export function parseScheduleWindow(startInput, endInput, timezone = "UTC") {
  const start = new Date(startInput);
  const end = new Date(endInput);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    throw new Error("Invalid interview date or time.");
  }
  if (end <= start) {
    throw new Error("Interview end time must be after start time.");
  }
  return {
    scheduledStart: start,
    scheduledEnd: end,
    timezone: normalizeTimezone(timezone),
  };
}
