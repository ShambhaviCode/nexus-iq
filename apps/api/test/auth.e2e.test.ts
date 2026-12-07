import { createHmac } from "node:crypto";
import { BODY_TRANSPORT, CSRF, type TestContext, bearer, createTestApp, registerUser } from "./support/test-app";

describe(`auth (persistence=${process.env["TEST_PERSISTENCE"] ?? "memory"})`, () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => ctx.reset());

  describe("registration", () => {
    it("creates user, organization and an OWNER workspace; browser clients get HttpOnly cookies, not body tokens", async () => {
      const res = await ctx
        .http()
        .post("/v1/auth/register")
        .set(CSRF)
        .send({ email: "Coach@Example.TEST", password: "correct horse battery", displayName: "Coach", organizationName: "Team Nova" })
        .expect(201);
      expect(res.body.user.email).toBe("coach@example.test");
      expect(res.body.accessToken).toBeUndefined();
      expect(res.body.refreshToken).toBeUndefined();
      const cookies = ([] as string[]).concat(res.headers["set-cookie"] ?? []);
      const access = cookies.find((c) => c.startsWith("nx_access="));
      const refresh = cookies.find((c) => c.startsWith("nx_refresh="));
      expect(access).toMatch(/HttpOnly/);
      expect(access).toMatch(/SameSite=Lax/);
      expect(refresh).toMatch(/HttpOnly/);
      expect(refresh).toMatch(/Path=\/v1\/auth/);
      expect(refresh).toMatch(/SameSite=Strict/);
    });

    it("rejects invalid payloads with problem+json listing fields", async () => {
      const res = await ctx.http().post("/v1/auth/register").set(CSRF).send({ email: "nope", password: "short" }).expect(400);
      expect(res.headers["content-type"]).toMatch(/application\/problem\+json/);
      expect(res.body.code).toBe("VALIDATION_FAILED");
      const paths = (res.body.errors as { path: string }[]).map((e) => e.path);
      expect(paths).toEqual(expect.arrayContaining(["email", "password", "displayName", "organizationName"]));
    });

    it("rejects duplicate email with 409", async () => {
      const u = await registerUser(ctx, "dup");
      const res = await ctx
        .http()
        .post("/v1/auth/register")
        .set(CSRF)
        .send({ email: u.email.toUpperCase(), password: "another long password", displayName: "x", organizationName: "Other Org" })
        .expect(409);
      expect(res.body.code).toBe("EMAIL_TAKEN");
    });

    it("lets two different people register organizations with the same name", async () => {
      const body = (email: string) => ({ email, password: "correct horse battery", displayName: "Coach", organizationName: "Cloud9 LoL Staff" });
      await ctx.http().post("/v1/auth/register").set(CSRF).send(body("first@example.test")).expect(201);
      const res = await ctx.http().post("/v1/auth/register").set(CSRF).send(body("second@example.test")).expect(201);
      expect(res.body.user.email).toBe("second@example.test");
    });
  });

  describe("login", () => {
    it("authenticates with correct credentials", async () => {
      const u = await registerUser(ctx, "login");
      const res = await ctx.http().post("/v1/auth/login").set(CSRF).set(BODY_TRANSPORT).send({ email: u.email, password: u.password }).expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      await ctx.http().get("/v1/auth/me").set(bearer(res.body.accessToken)).expect(200);
    });

    it("returns the same 401 for wrong password and unknown email", async () => {
      const u = await registerUser(ctx, "wrongpw");
      const wrong = await ctx.http().post("/v1/auth/login").set(CSRF).send({ email: u.email, password: "not the password!" }).expect(401);
      const unknown = await ctx.http().post("/v1/auth/login").set(CSRF).send({ email: "ghost@example.test", password: "whatever-123456" }).expect(401);
      expect(wrong.body.code).toBe("INVALID_CREDENTIALS");
      expect(unknown.body.code).toBe("INVALID_CREDENTIALS");
      expect(wrong.body.title).toBe(unknown.body.title);
    });
  });

  describe("unauthorized access", () => {
    it("requires authentication on protected routes", async () => {
      const res = await ctx.http().get("/v1/auth/me").expect(401);
      expect(res.body.code).toBe("AUTHENTICATION_REQUIRED");
      await ctx.http().get("/v1/workspaces").expect(401);
    });

    it("rejects malformed, foreign-signed and alg=none tokens", async () => {
      const u = await registerUser(ctx, "forged");
      const [h, p] = u.accessToken.split(".");
      const foreignSig = createHmac("sha256", "attacker-secret-attacker-secret-0000").update(`${h}.${p}`).digest("base64url");
      const none = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString("base64url")}.${p}.`;
      for (const token of ["garbage", `${h}.${p}.${foreignSig}`, none]) {
        const res = await ctx.http().get("/v1/auth/me").set(bearer(token)).expect(401);
        expect(res.body.code).toBe("INVALID_ACCESS_TOKEN");
      }
    });

    it("rejects an expired access token", async () => {
      const u = await registerUser(ctx, "expired");
      await ctx.http().get("/v1/auth/me").set(bearer(u.accessToken)).expect(200);
      ctx.clock.advance((ctx.config.ACCESS_TOKEN_TTL_SECONDS + 1) * 1000);
      const res = await ctx.http().get("/v1/auth/me").set(bearer(u.accessToken)).expect(401);
      expect(res.body.code).toBe("ACCESS_TOKEN_EXPIRED");
    });
  });

  describe("refresh token rotation", () => {
    it("rotates: issues a new pair and invalidates the old refresh token", async () => {
      const u = await registerUser(ctx, "rotate");
      const r1 = await ctx.http().post("/v1/auth/refresh").set(CSRF).set(BODY_TRANSPORT).send({ refreshToken: u.refreshToken }).expect(200);
      expect(r1.body.refreshToken).not.toBe(u.refreshToken);
      await ctx.http().get("/v1/auth/me").set(bearer(r1.body.accessToken)).expect(200);
      // rotation does not extend the absolute session lifetime
      const original = await ctx.http().post("/v1/auth/login").set(CSRF).set(BODY_TRANSPORT).send({ email: u.email, password: u.password });
      const rotated = await ctx.http().post("/v1/auth/refresh").set(CSRF).set(BODY_TRANSPORT).send({ refreshToken: original.body.refreshToken });
      expect(rotated.body.refreshTokenExpiresAt).toBe(original.body.refreshTokenExpiresAt);
    });

    it("detects reuse of a rotated token and revokes the whole family", async () => {
      const u = await registerUser(ctx, "reuse");
      const r1 = await ctx.http().post("/v1/auth/refresh").set(CSRF).set(BODY_TRANSPORT).send({ refreshToken: u.refreshToken }).expect(200);
      ctx.clock.advance((ctx.config.REFRESH_REUSE_GRACE_SECONDS + 1) * 1000);

      const replay = await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(401);
      expect(replay.body.code).toBe("INVALID_REFRESH_TOKEN");

      // the legitimate successor is now revoked too
      const successor = await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: r1.body.refreshToken }).expect(401);
      expect(successor.body.code).toBe("INVALID_REFRESH_TOKEN");
      // and so are the access tokens already issued to that session
      const at = await ctx.http().get("/v1/auth/me").set(bearer(r1.body.accessToken)).expect(401);
      expect(at.body.code).toBe("SESSION_REVOKED");

      const audit = await ctx.auditRows();
      expect(audit.some((a) => a.action === "auth.refresh_token.reuse_detected" && a.actorUserId === u.userId)).toBe(true);
    });

    it("does not let one login's reuse revoke another session", async () => {
      const u = await registerUser(ctx, "multi");
      const other = await ctx.http().post("/v1/auth/login").set(CSRF).set(BODY_TRANSPORT).send({ email: u.email, password: u.password }).expect(200);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(200);
      ctx.clock.advance((ctx.config.REFRESH_REUSE_GRACE_SECONDS + 1) * 1000);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(401);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: other.body.refreshToken }).expect(200);
      await ctx.http().get("/v1/auth/me").set(bearer(other.body.accessToken)).expect(200);
    });

    it("rejects an expired refresh token", async () => {
      const u = await registerUser(ctx, "refexp");
      ctx.clock.advance(ctx.config.REFRESH_TOKEN_TTL_DAYS * 86_400_000 + 1000);
      const res = await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(401);
      expect(res.body.code).toBe("REFRESH_TOKEN_EXPIRED");
    });

    it("rejects unknown tokens and a missing token", async () => {
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: "x".repeat(43) }).expect(401);
      const missing = await ctx.http().post("/v1/auth/refresh").set(CSRF).send({}).expect(401);
      expect(missing.body.code).toBe("REFRESH_TOKEN_MISSING");
    });

    it("logout revokes the refresh family and immediately invalidates outstanding access tokens", async () => {
      const u = await registerUser(ctx, "logout");
      await ctx.http().get("/v1/auth/me").set(bearer(u.accessToken)).expect(200);
      await ctx.http().post("/v1/auth/logout").set(CSRF).send({ refreshToken: u.refreshToken }).expect(204);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(401);
      const me = await ctx.http().get("/v1/auth/me").set(bearer(u.accessToken)).expect(401);
      expect(me.body.code).toBe("SESSION_REVOKED");
    });

    it("treats concurrent refreshes of the same token as a retryable race, not theft", async () => {
      const u = await registerUser(ctx, "race");
      const send = () => ctx.http().post("/v1/auth/refresh").set(CSRF).set(BODY_TRANSPORT).send({ refreshToken: u.refreshToken });
      const results = await Promise.all([send(), send(), send()]);
      const ok = results.filter((r) => r.status === 200);
      const raced = results.filter((r) => r.status === 409);
      expect(ok).toHaveLength(1);
      expect(raced).toHaveLength(2);
      for (const r of raced) expect(r.body.code).toBe("REFRESH_RACE");
      // the winning session is intact and keeps working
      const winner = ok[0]!.body as { accessToken: string; refreshToken: string };
      await ctx.http().get("/v1/auth/me").set(bearer(winner.accessToken)).expect(200);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: winner.refreshToken }).expect(200);
    });
  });

  describe("cookie flow and CSRF", () => {
    it("refreshes from the HttpOnly cookie only when the CSRF header is present", async () => {
      const reg = await ctx
        .http()
        .post("/v1/auth/register")
        .set(CSRF)
        .send({ email: "cookie@example.test", password: "correct horse battery", displayName: "C", organizationName: "Cookie Org" })
        .expect(201);
      const cookies = ([] as string[]).concat(reg.headers["set-cookie"] ?? []).map((c) => c.split(";")[0]).join("; ");

      const blocked = await ctx.http().post("/v1/auth/refresh").set("cookie", cookies).send({}).expect(403);
      expect(blocked.body.code).toBe("CSRF_HEADER_MISSING");

      const ok = await ctx.http().post("/v1/auth/refresh").set("cookie", cookies).set(CSRF).send({}).expect(200);
      expect(([] as string[]).concat(ok.headers["set-cookie"] ?? []).some((c) => c.startsWith("nx_refresh="))).toBe(true);

      const me = await ctx.http().get("/v1/auth/me").set("cookie", cookies).expect(200);
      expect(me.body.email).toBe("cookie@example.test");
    });
  });

  describe("hardening", () => {
    it("sets security headers and echoes request IDs", async () => {
      const res = await ctx.http().get("/health/live").set("x-request-id", "req-12345678").expect(200);
      expect(res.headers["x-request-id"]).toBe("req-12345678");
      expect(res.headers["content-security-policy"]).toContain("default-src 'none'");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBe("SAMEORIGIN");
      expect(res.headers["x-powered-by"]).toBeUndefined();
    });

    it("replaces malformed inbound request IDs and includes the ID in error bodies", async () => {
      const res = await ctx.http().get("/v1/auth/me").set("x-request-id", "bad id with spaces").expect(401);
      expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
      expect(res.body.requestId).toBe(res.headers["x-request-id"]);
    });

    it("reports readiness of database and redis", async () => {
      const res = await ctx.http().get("/health/ready").expect(200);
      expect(res.body).toEqual({ status: "ok", checks: { database: "up", redis: "up" } });
    });

    it("never writes passwords or tokens into audit logs", async () => {
      const u = await registerUser(ctx, "auditsecrets");
      await ctx.http().post("/v1/auth/login").set(CSRF).send({ email: u.email, password: "definitely-wrong-password" }).expect(401);
      const r = await ctx.http().post("/v1/auth/refresh").set(CSRF).set(BODY_TRANSPORT).send({ refreshToken: u.refreshToken }).expect(200);
      ctx.clock.advance((ctx.config.REFRESH_REUSE_GRACE_SECONDS + 1) * 1000);
      await ctx.http().post("/v1/auth/refresh").set(CSRF).send({ refreshToken: u.refreshToken }).expect(401);
      const dump = JSON.stringify(await ctx.auditRows());
      for (const secret of [u.password, "definitely-wrong-password", u.refreshToken, r.body.refreshToken, u.accessToken]) {
        expect(dump).not.toContain(secret);
      }
      const actions = (await ctx.auditRows()).map((a) => a.action);
      expect(actions).toEqual(
        expect.arrayContaining(["auth.user.registered", "auth.login.failed", "auth.session.refreshed", "auth.refresh_token.reuse_detected"]),
      );
    });
  });
});

describe("rate limiting on auth endpoints", () => {
  let ctx: TestContext;
  beforeAll(async () => {
    ctx = await createTestApp({ RATE_LIMIT_AUTH_PER_MINUTE: "3" });
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => ctx.reset());

  it("returns 429 problem+json after the per-minute auth limit, without affecting non-auth routes", async () => {
    for (let i = 0; i < 3; i++) {
      await ctx.http().post("/v1/auth/login").set(CSRF).send({ email: "rl@example.test", password: "whatever-123456" }).expect(401);
    }
    const limited = await ctx.http().post("/v1/auth/login").set(CSRF).send({ email: "rl@example.test", password: "whatever-123456" }).expect(429);
    expect(limited.body.code).toBe("RATE_LIMITED");
    expect(limited.headers["content-type"]).toMatch(/application\/problem\+json/);
    await ctx.http().get("/health/live").expect(200);
  });
});
