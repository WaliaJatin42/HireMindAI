import mammoth from "mammoth";
import { extractText } from "unpdf";
import { readStoredObjectBuffer } from "./storage.js";

/**
 * Extracts plain text from an uploaded resume Buffer (PDF, DOCX, or TXT).
 */
export async function extractTextFromBuffer(buffer, { mimeType = "", fileName = "" } = {}) {
  if (!buffer || buffer.length === 0) return "";
  const lowerName = String(fileName || "").toLowerCase();
  const lowerMime = String(mimeType || "").toLowerCase();

  if (lowerMime.includes("text/plain") || lowerName.endsWith(".txt")) {
    return buffer.toString("utf8").trim();
  }

  if (lowerMime.includes("pdf") || lowerName.endsWith(".pdf")) {
    const { text } = await extractText(new Uint8Array(buffer), { mergePages: true });
    return String(text || "").trim();
  }

  if (
    lowerMime.includes("wordprocessingml") ||
    lowerName.endsWith(".docx")
  ) {
    const result = await mammoth.extractRawText({ buffer });
    return String(result.value || "").trim();
  }

  return "";
}

/**
 * Reads a resume record's file from private storage and extracts readable text.
 */
export async function extractTextFromResumeRecord(resume) {
  if (!resume) return "";
  if (resume.extractedText && resume.extractedText.trim().length >= 20) {
    return resume.extractedText.trim();
  }
  if (!resume.storageKey) return "";

  const buffer = await readStoredObjectBuffer({
    key: resume.storageKey,
    provider: resume.storageProvider || "local",
  });
  if (!buffer) return "";

  return extractTextFromBuffer(buffer, {
    mimeType: resume.mimeType,
    fileName: resume.originalFileName,
  });
}
