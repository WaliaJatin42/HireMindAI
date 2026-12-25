import crypto from "node:crypto";
import path from "node:path";
import { AppError } from "./api-response.js";

export const MAX_RESUME_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_BULK_UPLOAD_FILES = 20;

const ALLOWED_EXTENSIONS = new Set([".pdf", ".doc", ".docx", ".txt"]);
const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "text/plain",
]);

// Standard EICAR antivirus test signature
const EICAR_SIGNATURE = "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

// Suspicious active-content patterns rejected during malware screening
const SUSPICIOUS_PATTERNS = [
  /<script[\s>]/i,
  /\/JavaScript\b/i,
  /\/Launch\b/i,
  /\/OpenAction\b/i,
  /powershell(?:\.exe)?\s+-e(?:nc)?/i,
  /cmd\.exe\s+\/c/i,
];

export function sanitizeFileName(rawName) {
  const base = path.basename(String(rawName ?? "resume.pdf"));
  return base.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "resume.pdf";
}

function hasValidMagicBytes(buffer, ext) {
  if (!buffer || buffer.length < 4) {
    return ext === ".txt" && buffer.length > 0;
  }
  const header4 = buffer.subarray(0, 4).toString("hex").toUpperCase();
  const headerAscii = buffer.subarray(0, 5).toString("ascii");

  // Reject disguised Windows/ELF executables regardless of extension
  if (header4.startsWith("4D5A") || header4 === "7F454C46") {
    return false;
  }

  if (ext === ".pdf") return headerAscii === "%PDF-";
  if (ext === ".docx") return header4 === "504B0304"; // ZIP container
  if (ext === ".doc") return header4 === "D0CF11E0"; // OLE2 container
  if (ext === ".txt") {
    // Reject obvious binary NUL bytes
    return !buffer.subarray(0, 1024).includes(0);
  }
  return false;
}

/**
 * Screens an uploaded file buffer for malware signatures and suspicious active content.
 * Designed as a clean gate where ClamAV (`CLAMAV_HOST`) can be plugged in later.
 */
export function scanFileBuffer(buffer) {
  const sample = buffer.toString("latin1");

  if (sample.includes(EICAR_SIGNATURE)) {
    return { status: "QUARANTINED", detail: "EICAR malware test signature detected." };
  }

  for (const pattern of SUSPICIOUS_PATTERNS) {
    if (pattern.test(sample)) {
      return {
        status: "QUARANTINED",
        detail: "Suspicious executable or embedded script content detected.",
      };
    }
  }

  return { status: "CLEAN", detail: null };
}

/**
 * Full resume upload validation: extension, MIME type, size limit, magic bytes,
 * SHA-256 checksum, and malware screening.
 */
export async function validateResumeUpload(file) {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new AppError("INVALID_FILE", "No file provided.", 400);
  }

  const originalFileName = sanitizeFileName(file.name);
  const ext = path.extname(originalFileName).toLowerCase();
  const mimeType = String(file.type || "").toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    throw new AppError(
      "UNSUPPORTED_FILE_TYPE",
      "Only PDF, DOC, DOCX, and TXT resumes are allowed.",
      400,
    );
  }

  if (mimeType && !ALLOWED_MIME_TYPES.has(mimeType)) {
    throw new AppError(
      "UNSUPPORTED_FILE_TYPE",
      `Unsupported MIME type (${mimeType}). Upload PDF, DOC, DOCX, or TXT.`,
      400,
    );
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  if (buffer.length === 0) {
    throw new AppError("EMPTY_FILE", "Uploaded file is empty.", 400);
  }

  if (buffer.length > MAX_RESUME_BYTES) {
    throw new AppError(
      "FILE_TOO_LARGE",
      `Resume exceeds the ${MAX_RESUME_BYTES / (1024 * 1024)} MB size limit.`,
      413,
    );
  }

  if (!hasValidMagicBytes(buffer, ext)) {
    throw new AppError(
      "INVALID_FILE_SIGNATURE",
      "File content does not match its declared extension or appears to be an executable.",
      400,
    );
  }

  const scan = scanFileBuffer(buffer);
  if (scan.status === "QUARANTINED") {
    throw new AppError("MALWARE_DETECTED", `Upload blocked: ${scan.detail}`, 422);
  }

  const checksumSha256 = crypto.createHash("sha256").update(buffer).digest("hex");
  const resolvedMime =
    mimeType ||
    (ext === ".pdf"
      ? "application/pdf"
      : ext === ".docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : ext === ".doc"
          ? "application/msword"
          : "text/plain");

  // Basic text extraction for TXT resumes so search works immediately.
  const extractedText = ext === ".txt" ? buffer.toString("utf8").slice(0, 20000) : null;

  return {
    buffer,
    originalFileName,
    ext,
    mimeType: resolvedMime,
    sizeBytes: buffer.length,
    checksumSha256,
    scanStatus: scan.status,
    scanDetail: scan.detail,
    extractedText,
  };
}
