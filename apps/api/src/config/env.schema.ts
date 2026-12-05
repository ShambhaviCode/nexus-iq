import { z } from "zod";

const booleanFromString = z
  .enum(["true", "false", "1", "0"])
  .transform((v) => v === "true" || v === "1");

const csv = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim()).filter(Boolean));

/**
 * Every environment variable the API reads. Values are validated once at startup;
 * the process exits before listening if anything required is missing or malformed.
 * Documented in docs/engineering/ENVIRONMENT.md — keep both in sync.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),

    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, "must be a postgresql:// URL"),
    REDIS_URL: z.string().regex(/^rediss?:\/\//, "must be a redis:// or rediss:// URL"),

    JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
    JWT_ISSUER: z.string().min(1).default("nexus-iq"),
    JWT_AUDIENCE: z.string().min(1).default("nexus-iq-api"),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** A rotated refresh token presented again within this window is treated as a benign race (409), not theft. */
    REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).max(60).default(10),

    COOKIE_SECURE: booleanFromString.optional(),
    COOKIE_DOMAIN: z.string().min(1).optional(),
    /** Path prefix under which browsers reach the API (e.g. "/api" behind the web app's rewrite). */
    COOKIE_PATH_PREFIX: z.string().regex(/^(\/[A-Za-z0-9_-]+)*$/, "must be empty or like /api").default(""),
    CORS_ORIGINS: csv.pipe(z.array(z.url())).optional(),

    ARGON2_MEMORY_KIB: z.coerce.number().int().min(19456).default(19456),
    ARGON2_TIME_COST: z.coerce.number().int().min(2).default(2),
    ARGON2_PARALLELISM: z.coerce.number().int().min(1).max(16).default(1),

    RATE_LIMIT_GLOBAL_PER_MINUTE: z.coerce.number().int().min(1).default(300),
    RATE_LIMIT_AUTH_PER_MINUTE: z.coerce.number().int().min(1).default(10),

    /** Internal URL of the Python analytics service (FastAPI). */
    ANALYTICS_BASE_URL: z.url().default("http://127.0.0.1:8000"),
    ANALYTICS_TIMEOUT_MS: z.coerce.number().int().min(500).max(120_000).default(20_000),
    /** Optional: enables the AI coach. Without it the feature reports AI_PROVIDER_NOT_CONFIGURED. */
    ANTHROPIC_API_KEY: z.string().min(20).optional(),
    ANTHROPIC_MODEL: z.string().min(3).default("claude-sonnet-5-5"),
    ANTHROPIC_MAX_TOKENS: z.coerce.number().int().min(512).max(16_000).default(4096),
    /** Optional path to the synthetic demo dataset JSON; enables "Load demo data". */
    DEMO_DATASET_PATH: z.string().min(1).optional(),
    /** Run the BullMQ ingestion worker inside the API process (set false when running dist/src/worker.js separately). */
    WORKER_ENABLED: booleanFromString.default(true),
    IMPORT_MAX_BYTES: z.coerce.number().int().min(1024).max(50 * 1024 * 1024).default(15 * 1024 * 1024),
    SENTRY_DSN: z.url().optional(),
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().optional(),

    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    SWAGGER_ENABLED: booleanFromString.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === "production") {
      if (env.COOKIE_SECURE === false) {
        ctx.addIssue({ code: "custom", path: ["COOKIE_SECURE"], message: "must not be false in production" });
      }
      if (!env.CORS_ORIGINS || env.CORS_ORIGINS.length === 0) {
        ctx.addIssue({ code: "custom", path: ["CORS_ORIGINS"], message: "is required in production" });
      }
    }
  })
  .transform((env) => ({
    ...env,
    COOKIE_SECURE: env.COOKIE_SECURE ?? env.NODE_ENV === "production",
    SWAGGER_ENABLED: env.SWAGGER_ENABLED ?? env.NODE_ENV !== "production",
    CORS_ORIGINS: env.CORS_ORIGINS ?? [],
  }));

export type AppConfig = z.infer<typeof envSchema>;

export class ConfigValidationError extends Error {
  constructor(public readonly issues: { variable: string; message: string }[]) {
    super(
      "Invalid environment configuration:\n" +
        issues.map((i) => `  - ${i.variable}: ${i.message}`).join("\n"),
    );
    this.name = "ConfigValidationError";
  }
}

/** Parses the environment. Never includes variable values in error output (they may be secrets). */
export function loadConfig(source: Record<string, string | undefined> = process.env): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new ConfigValidationError(
      result.error.issues.map((issue) => ({
        variable: issue.path.join(".") || "(root)",
        message: issue.code === "invalid_type" && issue.input === undefined ? "is required" : issue.message,
      })),
    );
  }
  return result.data;
}
