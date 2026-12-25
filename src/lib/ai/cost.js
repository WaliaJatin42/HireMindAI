/**
 * Approximate USD cost per 1M tokens for OpenAI models used in HireMind AI.
 * Update as models/pricing change.
 */
const MODEL_PRICING_PER_MILLION = {
  "gpt-4o-mini": { input: 0.15, output: 0.6 },
  "gpt-4o": { input: 2.5, output: 10.0 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6 },
  "gpt-4.1": { input: 2.0, output: 8.0 },
};

const DEFAULT_PRICING = { input: 0.5, output: 1.5 };

export function estimateOpenAICostUsd(model, promptTokens = 0, completionTokens = 0) {
  const pricing = MODEL_PRICING_PER_MILLION[model] ?? DEFAULT_PRICING;
  const cost =
    (Math.max(0, promptTokens) / 1_000_000) * pricing.input +
    (Math.max(0, completionTokens) / 1_000_000) * pricing.output;
  return Number(cost.toFixed(6));
}
