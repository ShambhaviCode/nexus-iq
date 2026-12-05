import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Params } from "nestjs-pino";
import { type AppConfig } from "../../config/env.schema";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

/** Accepts a well-formed inbound x-request-id (from a load balancer) or generates one; always echoes it. */
export function resolveRequestId(req: IncomingMessage, res: ServerResponse): string {
  const inbound = req.headers["x-request-id"];
  const id = typeof inbound === "string" && REQUEST_ID_PATTERN.test(inbound) ? inbound : randomUUID();
  res.setHeader("x-request-id", id);
  return id;
}

/** Paths whose values must never reach logs. */
export const LOG_REDACT_PATHS = [
  "req.headers.authorization",
  "req.headers.cookie",
  'res.headers["set-cookie"]',
  "*.password",
  "*.refreshToken",
  "*.accessToken",
  "*.passwordHash",
];

export function buildLoggerParams(config: AppConfig): Params {
  return {
    pinoHttp: {
      level: config.LOG_LEVEL,
      genReqId: resolveRequestId,
      redact: { paths: LOG_REDACT_PATHS, censor: "[REDACTED]" },
      customProps: () => ({ service: "nexus-api" }),
      autoLogging: { ignore: (req) => req.url?.startsWith("/health") ?? false },
      transport:
        config.NODE_ENV === "development" ? { target: "pino-pretty", options: { singleLine: true } } : undefined,
    },
  };
}
