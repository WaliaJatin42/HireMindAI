import OpenAI from "openai";
import { getEnv, requireEnv } from "@/lib/env";

const GEMINI_OPENAI_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/openai/";
const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";

let cachedClient = null;
let cachedSignature = "";

/**
 * Returns the active AI client using the OpenAI SDK.
 * Prefers Google Gemini (`GEMINI_API_KEY`) when configured so free-tier testing
 * works across every AI module; falls back to OpenAI (`OPENAI_API_KEY`).
 */
export function getAiClient() {
  const env = getEnv();
  const useGemini = Boolean(env.GEMINI_API_KEY);
  const provider = useGemini ? "gemini" : "openai";
  const apiKey = useGemini ? env.GEMINI_API_KEY : requireEnv("OPENAI_API_KEY");
  const defaultModel = useGemini
    ? env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL
    : "gpt-4o-mini";
  const signature = `${provider}:${apiKey.slice(-6)}:${defaultModel}`;

  if (!cachedClient || cachedSignature !== signature) {
    cachedClient = new OpenAI({
      apiKey,
      ...(useGemini ? { baseURL: GEMINI_OPENAI_BASE_URL } : {}),
    });
    cachedSignature = signature;
  }

  return { client: cachedClient, provider, defaultModel };
}

/**
 * Backwards-compatible helper returning the configured OpenAI-compatible client.
 */
export function getOpenAI() {
  return getAiClient().client;
}
