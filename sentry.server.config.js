import * as Sentry from "@sentry/nextjs";

const dsn = process.env.SENTRY_DSN ?? process.env.NEXT_PUBLIC_SENTRY_DSN;
const environment = process.env.APP_ENV ?? process.env.NODE_ENV;

Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment,
  tracesSampleRate: environment === "production" ? 0.1 : 1.0,
  // @vercel/otel owns the Node.js TracerProvider in src/instrumentation.js.
  // Keep Sentry from registering a competing provider while linking errors/logs to active spans.
  enableOpenTelemetrySetup: false,
  integrations: [Sentry.openTelemetryIntegration()],
});
