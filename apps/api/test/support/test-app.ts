import "reflect-metadata";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { Test } from "@nestjs/testing";
import type { NestExpressApplication } from "@nestjs/platform-express";
import type { DynamicModule, Type } from "@nestjs/common";
import { Redis } from "ioredis";
import { Client } from "pg";
import request from "supertest";
import { AppModule } from "../../src/app.module";
import { configureApp } from "../../src/bootstrap";
import { Clock } from "../../src/common/time/clock";
import { type AppConfig, loadConfig } from "../../src/config/env.schema";
import { InMemoryStore, createInMemoryPersistenceModule } from "./in-memory-persistence";
import { LlmClient, LlmClientFactory } from "../../src/intelligence/llm/llm-client";
import { IngestionQueue } from "../../src/ingestion/ingestion.queue";

export class MutableClock extends Clock {
  private offsetMs = 0;
  now(): Date {
    return new Date(Date.now() + this.offsetMs);
  }
  advance(ms: number): void {
    this.offsetMs += ms;
  }
  reset(): void {
    this.offsetMs = 0;
  }
}

export interface AuditRow {
  action: string;
  workspaceId: string | null;
  actorUserId: string | null;
  entityId: string | null;
  metadata: unknown;
}

export interface TestContext {
  /** Waits for background ingestion jobs (domain mode). */
  drainIngestion(): Promise<void>;
  app: NestExpressApplication;
  config: AppConfig;
  clock: MutableClock;
  mode: "memory" | "prisma";
  http(): ReturnType<typeof request>;
  reset(): Promise<void>;
  auditRows(): Promise<AuditRow[]>;
  close(): Promise<void>;
}

export const persistenceMode = (): "memory" | "prisma" => (process.env["TEST_PERSISTENCE"] === "prisma" ? "prisma" : "memory");

const TABLES = [
  "intelligence_queries",
  "reports",
  "draft_scenarios",
  "data_quality_issues",
  "gold_frames",
  "match_events",
  "match_draft_actions",
  "match_participants",
  "match_team_stats",
  "matches",
  "series",
  "tournaments",
  "players",
  "teams",
  "import_payloads",
  "import_batches",
  "audit_logs", "refresh_tokens", "workspace_members", "workspaces", "organization_members", "organizations", "users"];

export interface TestAppOptions {
  /** Replaces the Anthropic client (domain mode only). `null` = AI not configured. */
  llm?: LlmClient | null;
}

export const DEMO_DATASET_PATH = path.resolve(__dirname, "../../../analytics/fixtures/demo/demo-dataset.json");
export const DEMO_CSV_PATH = path.resolve(__dirname, "../../../analytics/fixtures/demo/demo-rows.csv");

export async function createTestApp(envOverrides: Record<string, string> = {}, options: TestAppOptions = {}): Promise<TestContext> {
  const mode = persistenceMode();
  const config = loadConfig({
    NODE_ENV: "test",
    DATABASE_URL: process.env["TEST_DATABASE_URL"] ?? "postgresql://nexus:nexus_dev_password@127.0.0.1:5432/nexus_test",
    REDIS_URL: process.env["TEST_REDIS_URL"] ?? "redis://127.0.0.1:6379/15",
    JWT_ACCESS_SECRET: randomBytes(32).toString("hex"),
    LOG_LEVEL: "silent",
    COOKIE_SECURE: "false",
    RATE_LIMIT_AUTH_PER_MINUTE: "1000",
    RATE_LIMIT_GLOBAL_PER_MINUTE: "10000",
    ANALYTICS_BASE_URL: process.env["TEST_ANALYTICS_URL"] ?? "http://127.0.0.1:8000",
    DEMO_DATASET_PATH,
    ...envOverrides,
  });

  const store = new InMemoryStore();
  let persistence: Type | DynamicModule;
  if (mode === "prisma") {
    const mod = await import("../../src/infrastructure/prisma/prisma-persistence.module.js");
    persistence = mod.PrismaPersistenceModule;
  } else {
    persistence = createInMemoryPersistenceModule(store);
  }

  const clock = new MutableClock();
  let builder = Test.createTestingModule({ imports: [AppModule.register(config, persistence, { domain: mode === "prisma" })] })
    .overrideProvider(Clock)
    .useValue(clock);
  if (mode === "prisma" && options.llm !== undefined) {
    const llm = options.llm;
    builder = builder.overrideProvider(LlmClientFactory).useValue({ create: () => llm });
  }
  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app, config);
  await app.init();

  const redis = new Redis(config.REDIS_URL);
  const pg = mode === "prisma" ? new Client({ connectionString: config.DATABASE_URL }) : undefined;
  await pg?.connect();

  return {
    drainIngestion: () => app.get(IngestionQueue).drain(),
    app,
    config,
    clock,
    mode,
    http: () => request(app.getHttpServer()),
    async reset() {
      clock.reset();
      await redis.flushdb();
      if (pg) await pg.query(`TRUNCATE ${TABLES.join(", ")} CASCADE`);
      else store.reset();
    },
    async auditRows() {
      if (pg) {
        const r = await pg.query<AuditRow>(
          `SELECT action, workspace_id AS "workspaceId", actor_user_id AS "actorUserId", entity_id AS "entityId", metadata FROM audit_logs ORDER BY created_at`,
        );
        return r.rows;
      }
      return store.audit.map((a) => ({
        action: a.action,
        workspaceId: a.workspaceId ?? null,
        actorUserId: a.actorUserId ?? null,
        entityId: a.entityId ?? null,
        metadata: a.metadata ?? null,
      }));
    },
    async close() {
      await app.close();
      await redis.quit();
      await pg?.end();
    },
  };
}

export const CSRF = { "x-nexus-csrf": "1" } as const;
export const BODY_TRANSPORT = { "x-nexus-token-transport": "body" } as const;

export interface RegisteredUser {
  userId: string;
  email: string;
  password: string;
  accessToken: string;
  refreshToken: string;
  workspaceId: string;
  organizationId: string;
}

let seq = 0;
export async function registerUser(ctx: TestContext, label = "user"): Promise<RegisteredUser> {
  seq += 1;
  const email = `${label}.${seq}.${Date.now()}@example.test`;
  const password = "correct horse battery staple";
  const res = await ctx
    .http()
    .post("/v1/auth/register")
    .set(CSRF)
    .set(BODY_TRANSPORT)
    .send({ email, password, displayName: label, organizationName: `${label} org ${seq}` })
    .expect(201);
  const body = res.body as { user: { id: string }; accessToken: string; refreshToken: string };
  const ws = await ctx.http().get("/v1/workspaces").set("authorization", `Bearer ${body.accessToken}`).expect(200);
  const first = (ws.body as { id: string; organizationId: string }[])[0];
  if (!first) throw new Error("registration did not create a workspace");
  return {
    userId: body.user.id,
    email,
    password,
    accessToken: body.accessToken,
    refreshToken: body.refreshToken,
    workspaceId: first.id,
    organizationId: first.organizationId,
  };
}

export const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
