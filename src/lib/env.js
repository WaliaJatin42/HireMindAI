import { z } from "zod";

const emptyToUndefined = (schema) =>
  z.preprocess((val) => (val === "" ? undefined : val), schema.optional());

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),

  DATABASE_URL: emptyToUndefined(z.string().url()),
  REDIS_URL: emptyToUndefined(z.string().url()),

  BETTER_AUTH_SECRET: emptyToUndefined(z.string().min(16)),
  BETTER_AUTH_URL: emptyToUndefined(z.string().url()),
  GOOGLE_CLIENT_ID: emptyToUndefined(z.string().min(1)),
  GOOGLE_CLIENT_SECRET: emptyToUndefined(z.string().min(1)),

  STORAGE_BUCKET: emptyToUndefined(z.string().min(1)),
  STORAGE_REGION: z.string().default("auto"),
  STORAGE_ENDPOINT: emptyToUndefined(z.string().url()),
  STORAGE_ACCESS_KEY_ID: emptyToUndefined(z.string().min(1)),
  STORAGE_SECRET_ACCESS_KEY: emptyToUndefined(z.string().min(1)),

  OPENAI_API_KEY: emptyToUndefined(z.string().min(1)),
  GEMINI_API_KEY: emptyToUndefined(z.string().min(1)),
  GEMINI_MODEL: emptyToUndefined(z.string().min(1)),

  RESEND_API_KEY: emptyToUndefined(z.string().min(1)),
  EMAIL_FROM: z.string().default("HireMind AI <no-reply@example.com>"),

  STRIPE_SECRET_KEY: emptyToUndefined(z.string().min(1)),
  STRIPE_WEBHOOK_SECRET: emptyToUndefined(z.string().min(1)),

  SENTRY_DSN: emptyToUndefined(z.string().url()),
  SENTRY_ORG: emptyToUndefined(z.string().min(1)),
  SENTRY_PROJECT: emptyToUndefined(z.string().min(1)),
  SENTRY_AUTH_TOKEN: emptyToUndefined(z.string().min(1)),

  OTEL_SERVICE_NAME: z.string().default("hiremind-ai"),
  OTEL_EXPORTER_OTLP_ENDPOINT: emptyToUndefined(z.string().url()),
  OTEL_EXPORTER_OTLP_HEADERS: emptyToUndefined(z.string().min(1)),
  OTEL_EXPORTER_OTLP_PROTOCOL: emptyToUndefined(
    z.enum(["grpc", "http/protobuf", "http/json"]),
  ),
});

let cachedEnv = null;

/**
 * Parses and caches server environment variables.
 * Optional service keys remain undefined until wired up so builds and
 * local smoke tests can run before external accounts are connected.
 */
export function getEnv() {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.flatten().fieldErrors;
    throw new Error(`Invalid server environment configuration: ${JSON.stringify(details)}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCache() {
  cachedEnv = null;
}

export function requireEnv(key) {
  const value = getEnv()[key];
  if (value === undefined || value === null || value === "") {
    throw new Error(`Missing required environment variable: ${String(key)}`);
  }
  return value;
}
