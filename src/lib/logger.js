import pino from "pino";
import { trace } from "@opentelemetry/api";

const isDevelopment = process.env.NODE_ENV === "development";
const level = process.env.LOG_LEVEL ?? (isDevelopment ? "debug" : "info");

export const logger = pino({
  level,
  base: {
    service: process.env.OTEL_SERVICE_NAME ?? "hiremind-ai",
    env: process.env.APP_ENV ?? process.env.NODE_ENV ?? "development",
  },
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers.cookie",
      "password",
      "apiKey",
      "secret",
      "token",
      "*.password",
      "*.apiKey",
      "*.secret",
      "*.token",
    ],
    censor: "[REDACTED]",
  },
  formatters: {
    level: (label) => ({ level: label }),
  },
  mixin: () => {
    const activeSpan = trace.getActiveSpan();
    if (!activeSpan) {
      return {};
    }
    const { traceId, spanId } = activeSpan.spanContext();
    return { traceId, spanId };
  },
  ...(isDevelopment
    ? {
        transport: {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
            ignore: "pid,hostname",
          },
        },
      }
    : {}),
});

export function createRequestLogger(requestId, context) {
  return logger.child({ requestId, ...context });
}
