/**
 * Must be imported before anything else in an entrypoint (main.ts / worker.ts) so auto-instrumentation can
 * patch http/express/pg/ioredis before they are loaded.
 *
 * - OpenTelemetry tracing is enabled only when OTEL_EXPORTER_OTLP_ENDPOINT is set (OTLP/HTTP exporter).
 * - Sentry error reporting is enabled only when SENTRY_DSN is set. When our OTel SDK is active, Sentry is told
 *   not to install its own OpenTelemetry setup so the two do not register competing tracer providers.
 * Reads process.env directly because it runs before config validation; values are validated again by env.schema.
 */
import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from "@opentelemetry/semantic-conventions";
import * as Sentry from "@sentry/nestjs";

const otlpEndpoint = process.env["OTEL_EXPORTER_OTLP_ENDPOINT"];
const sentryDsn = process.env["SENTRY_DSN"];
const serviceName = process.env["OTEL_SERVICE_NAME"] ?? "nexus-api";

export const telemetry = { tracing: false, sentry: false };

if (otlpEndpoint) {
  const sdk = new NodeSDK({
    resource: resourceFromAttributes({ [ATTR_SERVICE_NAME]: serviceName, [ATTR_SERVICE_VERSION]: "0.1.0" }),
    traceExporter: new OTLPTraceExporter({ url: `${otlpEndpoint.replace(/\/$/, "")}/v1/traces` }),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise without diagnostic value for this service.
        "@opentelemetry/instrumentation-fs": { enabled: false },
        "@opentelemetry/instrumentation-dns": { enabled: false },
        "@opentelemetry/instrumentation-net": { enabled: false },
      }),
    ],
  });
  sdk.start();
  telemetry.tracing = true;
  const shutdown = () => {
    sdk.shutdown().catch(() => undefined);
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
}

if (sentryDsn) {
  Sentry.init({
    dsn: sentryDsn,
    environment: process.env["NODE_ENV"] ?? "development",
    release: process.env["APP_RELEASE"],
    tracesSampleRate: 0,
    enableOpenTelemetrySetup: !telemetry.tracing,
    // Sentry 11 collects cookies, headers and bodies by default. This API handles tokens and passwords,
    // so every request-derived category is disabled; only the exception and stack are sent.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      genAI: { inputs: false, outputs: false },
    },
  });
  telemetry.sentry = true;
}
