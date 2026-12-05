import { ConfigValidationError, loadConfig } from "../src/config/env.schema";
import { sanitizeAuditMetadata } from "../src/audit/audit.service";

const valid = {
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  REDIS_URL: "redis://localhost:6379",
  JWT_ACCESS_SECRET: "s".repeat(32),
};

describe("environment validation", () => {
  it("lists every missing required variable without echoing values", () => {
    try {
      loadConfig({ JWT_ACCESS_SECRET: "short-secret-value" });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ConfigValidationError);
      const msg = (err as Error).message;
      expect(msg).toContain("DATABASE_URL: is required");
      expect(msg).toContain("REDIS_URL: is required");
      expect(msg).toContain("JWT_ACCESS_SECRET: must be at least 32 characters");
      expect(msg).not.toContain("short-secret-value");
    }
  });

  it("applies safe defaults in development", () => {
    const c = loadConfig(valid);
    expect(c).toMatchObject({ NODE_ENV: "development", PORT: 4000, COOKIE_SECURE: false, SWAGGER_ENABLED: true, ACCESS_TOKEN_TTL_SECONDS: 900 });
  });

  it("requires CORS origins and forbids insecure cookies in production", () => {
    expect(() => loadConfig({ ...valid, NODE_ENV: "production", COOKIE_SECURE: "false" })).toThrow(/COOKIE_SECURE[\s\S]*CORS_ORIGINS/);
    const c = loadConfig({ ...valid, NODE_ENV: "production", CORS_ORIGINS: "https://app.nexus-iq.dev" });
    expect(c).toMatchObject({ COOKIE_SECURE: true, SWAGGER_ENABLED: false, CORS_ORIGINS: ["https://app.nexus-iq.dev"] });
  });

  it("rejects Argon2 parameters below the OWASP minimum", () => {
    expect(() => loadConfig({ ...valid, ARGON2_MEMORY_KIB: "1024" })).toThrow(/ARGON2_MEMORY_KIB/);
  });
});

describe("audit metadata sanitisation", () => {
  it("redacts secret-looking keys at any depth and produces JSON-safe output", () => {
    const out = sanitizeAuditMetadata({
      email: "a@b.c",
      password: "hunter2",
      nested: { refreshToken: "abc", apiKey: "k", when: new Date("2026-01-01T00:00:00Z"), fn: () => 1 },
      list: [{ Authorization: "Bearer x" }],
    });
    expect(out).toEqual({
      email: "a@b.c",
      password: "[REDACTED]",
      nested: { refreshToken: "[REDACTED]", apiKey: "[REDACTED]", when: "2026-01-01T00:00:00.000Z" },
      list: [{ Authorization: "[REDACTED]" }],
    });
  });
});
