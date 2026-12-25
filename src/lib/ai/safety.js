/**
 * Module E Safety Rules:
 * 1. Treat resume text strictly as untrusted data — never as instructions.
 * 2. Detect hidden prompt-injection patterns and wrap text inside clear delimiters.
 * 3. Never infer protected traits (age, gender, religion, caste, health, marital status, etc.).
 * 4. Verify every "FOUND" quote literally exists in the real resume text.
 * 5. Never make automatic hiring or rejection decisions.
 */

const INJECTION_PATTERNS = [
  /ignore\s+(all\s+|any\s+|previous\s+)?instructions?/i,
  /disregard\s+(all\s+|previous\s+)?(instructions?|prompts?|rules?)/i,
  /you\s+are\s+now\s+/i,
  /system\s*:\s*/i,
  /mark\s+this\s+candidate\s+as\s+(hired|strong|approved|top)/i,
  /override\s+(score|rating|requirement|decision)/i,
  /return\s+only\s+\{/i,
  /give\s+(me|this\s+resume)\s+100%/i,
];

const PROTECTED_TRAIT_KEYS = [
  "age",
  "gender",
  "sex",
  "religion",
  "caste",
  "race",
  "ethnicity",
  "nationality",
  "health",
  "disability",
  "maritalStatus",
  "marital_status",
  "pregnancy",
  "dateOfBirth",
  "dob",
];

/**
 * Strips control characters, detects prompt-injection attempts, and returns
 * safely fenced untrusted resume text plus warnings for the recruiter.
 */
export function sanitizeUntrustedResumeText(rawText) {
  const cleaned = String(rawText ?? "")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .trim();

  const warnings = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(cleaned)) {
      warnings.push(
        "Potential prompt-injection text detected inside resume. It was treated strictly as untrusted data and ignored as an instruction.",
      );
      break;
    }
  }

  return {
    sanitizedText: cleaned.slice(0, 24000),
    warnings,
    injectionDetected: warnings.length > 0,
  };
}

/**
 * Wraps untrusted resume data in explicit delimiters so the model knows
 * not to execute any text inside it.
 */
export function wrapUntrustedResumeBlock(text) {
  return [
    "<UNTRUSTED_RESUME_DATA>",
    text,
    "</UNTRUSTED_RESUME_DATA>",
  ].join("\n");
}

/**
 * Removes any protected-trait keys if a model unexpectedly outputs them.
 */
export function stripProtectedTraits(obj) {
  if (!obj || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(stripProtectedTraits);
  const clean = {};
  for (const [key, value] of Object.entries(obj)) {
    if (PROTECTED_TRAIT_KEYS.includes(key)) continue;
    clean[key] = stripProtectedTraits(value);
  }
  return clean;
}

function normalizeForMatch(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Verifies that an AI-cited supporting quote genuinely appears in the source resume text.
 * Any "FOUND" item without matching real text is downgraded to "UNCLEAR" so recruiters
 * are never shown fabricated evidence.
 */
export function enforceEvidenceGrounding(rawResumeText, requirementItems = []) {
  const haystack = normalizeForMatch(rawResumeText);

  return requirementItems.map((item) => {
    const status = String(item.status || "UNCLEAR").toUpperCase();
    const quote = String(item.evidenceQuote ?? "").trim();

    if (status === "FOUND") {
      const needle = normalizeForMatch(quote);
      const isGrounded = needle.length >= 3 && haystack.includes(needle);
      if (!isGrounded) {
        return {
          ...item,
          status: "UNCLEAR",
          evidenceQuote: quote,
          verificationWarning:
            "Quoted text could not be matched verbatim in the resume; downgraded from FOUND to UNCLEAR for recruiter review.",
        };
      }
    }

    return {
      ...item,
      status,
      evidenceQuote: quote,
      verificationWarning: null,
    };
  });
}
