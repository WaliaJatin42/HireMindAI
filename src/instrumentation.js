import * as Sentry from "@sentry/nextjs";
import { OTLPHttpProtoTraceExporter, registerOTel } from "@vercel/otel";

export async function register() {
  const environment = process.env.APP_ENV ?? process.env.NODE_ENV;
  const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
  const hasExplicitOtlpEndpoint = Boolean(
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?.trim() ||
      process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim(),
  );

  // Align @vercel/otel sampling with environment unless explicitly overridden.
  process.env.OTEL_TRACES_SAMPLER ??= "parentbased_traceidratio";
  process.env.OTEL_TRACES_SAMPLER_ARG ??= environment === "production" ? "0.1" : "1.0";

  // When no explicit OTLP backend (e.g. Honeycomb) is configured, export @vercel/otel
  // spans straight to Sentry's OTLP trace intake so there is only one TracerProvider.
  let traceExporter;
  if (!hasExplicitOtlpEndpoint && dsn) {
    const sentryOtlp = Sentry.getOtlpTracesEndpoint(dsn);
    if (sentryOtlp) {
      traceExporter = new OTLPHttpProtoTraceExporter(sentryOtlp);
    }
  }

  registerOTel({
    serviceName: process.env.OTEL_SERVICE_NAME ?? "hiremind-ai",
    ...(traceExporter ? { traceExporter } : {}),
  });

  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("../sentry.server.config");
  }

  if (process.env.NEXT_RUNTIME === "edge") {
    await import("../sentry.edge.config");
  }
}

export const onRequestError = Sentry.captureRequestError;
