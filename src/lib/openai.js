import "server-only";
import OpenAI from "openai";
import { requireEnv } from "@/lib/env";

let openaiClient = null;

export function getOpenAI() {
  if (!openaiClient) {
    openaiClient = new OpenAI({
      apiKey: requireEnv("OPENAI_API_KEY"),
    });
  }
  return openaiClient;
}
