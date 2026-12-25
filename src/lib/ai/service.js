import { AppError } from "../api-response.js";
import { getAiClient } from "../openai.js";
import { logger } from "../logger.js";
import { estimateOpenAICostUsd } from "./cost.js";
import { AI_PROMPT_REGISTRY, renderPromptTemplate } from "./prompts.js";
import { enforceAiRateLimit } from "./rate-limit.js";

/**
 * Ensures the active prompt definition exists in `ai_prompt_versions` and returns it.
 */
export async function resolvePromptVersion(prismaClient, promptKey) {
  const activeDbPrompt = await prismaClient.aiPromptVersion.findFirst({
    where: { key: promptKey, isActive: true },
    orderBy: { version: "desc" },
  });
  if (activeDbPrompt) {
    return activeDbPrompt;
  }

  const builtIn = AI_PROMPT_REGISTRY[promptKey];
  if (!builtIn) {
    throw new AppError("UNKNOWN_PROMPT", `Unknown AI prompt key: ${promptKey}`, 400);
  }

  return prismaClient.aiPromptVersion.upsert({
    where: {
      key_version: { key: builtIn.key, version: builtIn.version },
    },
    update: { isActive: true },
    create: {
      key: builtIn.key,
      version: builtIn.version,
      model: builtIn.model,
      systemPrompt: builtIn.systemPrompt,
      userTemplate: builtIn.userTemplate,
      isActive: true,
    },
  });
}

function extractJsonObject(text) {
  const trimmed = String(text ?? "").trim();
  const unfenced = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  return JSON.parse(unfenced);
}

/**
 * Shared server-side AI service:
 * - Resolves versioned prompt from `ai_prompt_versions`
 * - Enforces per-user & per-organization rate limits
 * - Calls OpenAI server-side only (accepts optional injected client for tests)
 * - Validates JSON output strictly with Zod
 * - Logs token counts, estimated cost, latency, and status in `ai_usage_logs`
 */
export async function runStructuredAiPrompt({
  prismaClient,
  organizationId,
  userId = null,
  promptKey,
  variables = {},
  outputSchema,
  modelOverride,
  temperature = 0.4,
  openaiClient,
  rateLimits,
}) {
  if (!organizationId) {
    throw new AppError(
      "ORGANIZATION_REQUIRED",
      "A verified organization is required to run AI generation.",
      403,
    );
  }

  const promptRecord = await resolvePromptVersion(prismaClient, promptKey);
  // Allow tests to inject an openaiClient without requiring env keys.
  const aiConfig = openaiClient
    ? { client: openaiClient, provider: "openai", defaultModel: promptRecord.model }
    : getAiClient();
  const model =
    modelOverride ||
    (aiConfig.provider === "gemini" ? aiConfig.defaultModel : promptRecord.model);

  try {
    await enforceAiRateLimit({
      prismaClient,
      organizationId,
      userId,
      ...rateLimits,
    });
  } catch (err) {
    await prismaClient.aiUsageLog.create({
      data: {
        organizationId,
        userId,
        promptKey,
        promptVersionId: promptRecord.id,
        model,
        status: "rate_limited",
        errorMessage: err.message,
      },
    });
    throw err;
  }

  const startedAt = Date.now();
  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;

  try {
    const client = aiConfig.client;
    const userMessage = renderPromptTemplate(promptRecord.userTemplate, variables);

    const completion = await client.chat.completions.create({
      model,
      temperature,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: promptRecord.systemPrompt },
        { role: "user", content: userMessage },
      ],
    });

    const latencyMs = Date.now() - startedAt;
    promptTokens = completion.usage?.prompt_tokens ?? 0;
    completionTokens = completion.usage?.completion_tokens ?? 0;
    totalTokens = completion.usage?.total_tokens ?? promptTokens + completionTokens;
    const estimatedCostUsd = estimateOpenAICostUsd(model, promptTokens, completionTokens);

    const rawText = completion.choices?.[0]?.message?.content ?? "";
    let parsedJson;
    try {
      parsedJson = extractJsonObject(rawText);
    } catch {
      await prismaClient.aiUsageLog.create({
        data: {
          organizationId,
          userId,
          promptKey,
          promptVersionId: promptRecord.id,
          model,
          status: "validation_failed",
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd,
          latencyMs,
          errorMessage: "Model did not return valid JSON.",
        },
      });
      throw new AppError("AI_INVALID_OUTPUT", "AI returned invalid JSON. Please try again.", 502);
    }

    const validated = outputSchema.safeParse(parsedJson);
    if (!validated.success) {
      await prismaClient.aiUsageLog.create({
        data: {
          organizationId,
          userId,
          promptKey,
          promptVersionId: promptRecord.id,
          model,
          status: "validation_failed",
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd,
          latencyMs,
          errorMessage: JSON.stringify(validated.error.flatten().fieldErrors),
        },
      });
      throw new AppError(
        "AI_INVALID_OUTPUT",
        "AI draft failed schema validation. Please refine your prompt and try again.",
        502,
      );
    }

    await prismaClient.aiUsageLog.create({
      data: {
        organizationId,
        userId,
        promptKey,
        promptVersionId: promptRecord.id,
        model,
        status: "success",
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd,
        latencyMs,
      },
    });

    return {
      data: validated.data,
      meta: {
        promptKey,
        promptVersion: promptRecord.version,
        promptVersionId: promptRecord.id,
        model,
        usage: {
          promptTokens,
          completionTokens,
          totalTokens,
          estimatedCostUsd,
        },
        latencyMs,
      },
    };
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    const latencyMs = Date.now() - startedAt;
    const message = err?.message || "AI provider request failed.";
    logger.error({ err, promptKey, organizationId, model }, "AI generation request failed");

    await prismaClient.aiUsageLog.create({
      data: {
        organizationId,
        userId,
        promptKey,
        promptVersionId: promptRecord.id,
        model,
        status: "error",
        promptTokens,
        completionTokens,
        totalTokens,
        estimatedCostUsd: estimateOpenAICostUsd(model, promptTokens, completionTokens),
        latencyMs,
        errorMessage: message.slice(0, 500),
      },
    });

    if (err?.status === 429 || /no credits remaining|insufficient_quota|quota/i.test(message)) {
      throw new AppError(
        "AI_QUOTA_EXCEEDED",
        aiConfig.provider === "gemini"
          ? "Google Gemini rate limit or quota exceeded (429). Wait a minute and try again."
          : "Your OpenAI account has no credits remaining (429). Add billing credits or set GEMINI_API_KEY in .env to use Google Gemini free tier.",
        402,
      );
    }

    if (
      err?.status === 401 ||
      err?.status === 403 ||
      /incorrect api key|invalid api key|api_key_invalid/i.test(message)
    ) {
      throw new AppError(
        "AI_AUTH_ERROR",
        aiConfig.provider === "gemini"
          ? "GEMINI_API_KEY was rejected by Google Gemini. Double-check the key in .env."
          : "OPENAI_API_KEY was rejected by OpenAI (401). Check or replace the key in .env.",
        502,
      );
    }

    throw new AppError(
      "AI_SERVICE_ERROR",
      "Could not generate AI draft right now. Please try again later.",
      502,
    );
  }
}
