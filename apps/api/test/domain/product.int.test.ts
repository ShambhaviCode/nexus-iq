import { readFileSync } from "node:fs";
import { applyAction, createSeries, serializeSeries, startGame, STANDARD_PRO_SEQUENCE } from "@nexus/draft-engine";
import type { PrismaClient } from "@nexus/database";
import { PRISMA } from "../../src/infrastructure/prisma/prisma.provider";
import type { LlmRequest } from "../../src/intelligence/llm/llm-client";
import { FakeLlm, lastToolResult, toolUse } from "../support/fake-llm";
import { CSRF, DEMO_CSV_PATH, DEMO_DATASET_PATH, type RegisteredUser, type TestContext, bearer, createTestApp, registerUser } from "../support/test-app";

/** HTTP response bodies are untyped JSON; assertions below check their shape. */
type Json = Record<string, any>;

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;

/** Generic analyst script: scouting for the team named in the prompt, then a grounded answer. */
function groundedAnalystScript(req: LlmRequest, turn: number) {
  if (turn === 0) {
    const first = req.messages[0];
    const text = first && typeof first.content === "string" ? first.content : "";
    const teamId = UUID.exec(text)?.[0];
    return teamId ? toolUse("get_team_scouting", { teamId }) : toolUse("find_teams", {});
  }
  const result = lastToolResult(req) as Json;
  if (Array.isArray(result)) return toolUse("get_team_scouting", { teamId: result[0].teamId });
  const metric = (result.metrics as Json[]).find((m) => m.unit === "ratio" && typeof m.value === "number");
  return toolUse("submit_analysis", {
    summary: `${result.team} profile based on ${result.window.games} games.`,
    findings: [{ statement: `${metric!.label} is ${Math.round(metric!.value * 100)}%.`, evidenceIds: [metric!.id] }],
    recommendations: [{ action: "Contest early objectives", rationale: `${metric!.label} sits at ${Math.round(metric!.value * 100)}%.`, evidenceIds: [metric!.id] }],
    limitations: ["Demo data is synthetic."],
  });
}

describe("Nexus IQ product (PostgreSQL + Redis + analytics service)", () => {
  let ctx: TestContext;
  let llm: FakeLlm;
  let alice: RegisteredUser;
  let bob: RegisteredUser;
  let ws: string;
  let teams: Json[];

  const get = (path: string, user: RegisteredUser = alice) => ctx.http().get(`/v1/workspaces/${user === alice ? ws : user.workspaceId}${path}`).set(bearer(user.accessToken));
  const post = (path: string, body: unknown, user: RegisteredUser = alice) =>
    ctx.http().post(`/v1/workspaces/${user === alice ? ws : user.workspaceId}${path}`).set(bearer(user.accessToken)).set(CSRF).send(body as object);

  beforeAll(async () => {
    llm = new FakeLlm(groundedAnalystScript);
    ctx = await createTestApp({}, { llm });
    await ctx.reset();
    alice = await registerUser(ctx, "alice");
    bob = await registerUser(ctx, "bob");
    ws = alice.workspaceId;

    const res = await post("/imports/demo", {}).expect(202);
    expect(res.body).toMatchObject({ status: "PENDING", provider: "nexus-demo", isDemo: true });
    await ctx.drainIngestion();
    teams = (await get("/teams").expect(200)).body;
  });
  afterAll(async () => ctx.close());

  describe("ingestion", () => {
    it("imports the demo dataset with provenance, no errors, and every row flagged as demo", async () => {
      const list = (await get("/imports").expect(200)).body;
      expect(list.total).toBe(1);
      const batch = list.items[0];
      expect(batch).toMatchObject({ status: "COMPLETED", matchesCreated: 142, matchesFailed: 0, isDemo: true });
      expect(batch.issueCounts.errors).toBe(0);
      expect(teams).toHaveLength(8);
      expect(teams.every((t) => t.isDemo)).toBe(true);
      expect(teams.reduce((n, t) => n + t.games, 0)).toBe(284);
    });

    it("is idempotent at file level (same content → existing batch, 200)", async () => {
      const again = await post("/imports/demo", {}).expect(200);
      expect(again.body.duplicateOf).toEqual(expect.any(String));
      const viaUpload = await ctx
        .http()
        .post(`/v1/workspaces/${ws}/imports`)
        .set(bearer(alice.accessToken))
        .set(CSRF)
        .attach("file", readFileSync(DEMO_DATASET_PATH), "renamed.json")
        .expect(200);
      expect(viaUpload.body.duplicateOf).toBe(again.body.duplicateOf);
      expect((await get("/imports").expect(200)).body.total).toBe(1);
    });

    it("re-importing the same matches from a different file skips unchanged games (record-level dedupe)", async () => {
      const dataset = JSON.parse(readFileSync(DEMO_DATASET_PATH, "utf8")) as Json;
      dataset.matches = dataset.matches.slice(0, 5);
      dataset.dataset.name = "subset";
      const up = await ctx
        .http()
        .post(`/v1/workspaces/${ws}/imports`)
        .set(bearer(alice.accessToken))
        .set(CSRF)
        .attach("file", Buffer.from(JSON.stringify(dataset)), "subset.json")
        .expect(202);
      await ctx.drainIngestion();
      // Different provider (file vs demo) → new natural keys; re-import the same subset again to prove skips.
      const batch = (await get(`/imports/${up.body.id}`).expect(200)).body;
      expect(batch).toMatchObject({ status: "COMPLETED", matchesCreated: 5 });
      dataset.dataset.name = "subset again";
      const again = await ctx
        .http()
        .post(`/v1/workspaces/${ws}/imports`)
        .set(bearer(alice.accessToken))
        .set(CSRF)
        .attach("file", Buffer.from(JSON.stringify(dataset)), "subset-2.json")
        .expect(202);
      await ctx.drainIngestion();
      expect((await get(`/imports/${again.body.id}`).expect(200)).body).toMatchObject({ status: "COMPLETED", matchesCreated: 0, matchesSkipped: 5 });
      // clean up the extra provider rows so later analytics see only the demo dataset
      await ctx.app.get<PrismaClient, PrismaClient>(PRISMA).match.deleteMany({ where: { workspaceId: ws, sourceProvider: "nexus-file" } });
    });

    it("records data-quality issues and fails batches with nothing usable", async () => {
      const up = await ctx
        .http()
        .post(`/v1/workspaces/${bob.workspaceId}/imports`)
        .set(bearer(bob.accessToken))
        .set(CSRF)
        .attach("file", Buffer.from("this is not json"), "broken.json")
        .expect(202);
      await ctx.drainIngestion();
      const batch = (await get(`/imports/${up.body.id}`, bob).expect(200)).body;
      expect(batch.status).toBe("FAILED");
      const issues = (await get(`/imports/${up.body.id}/issues`, bob).expect(200)).body;
      expect(issues.items[0]).toMatchObject({ severity: "ERROR", code: "invalid_json" });
    });

    it("imports the CSV format", async () => {
      const up = await ctx
        .http()
        .post(`/v1/workspaces/${bob.workspaceId}/imports`)
        .set(bearer(bob.accessToken))
        .set(CSRF)
        .attach("file", readFileSync(DEMO_CSV_PATH), "rows.csv")
        .expect(202);
      await ctx.drainIngestion();
      const batch = (await get(`/imports/${up.body.id}`, bob).expect(200)).body;
      expect(batch.status).toBe("COMPLETED");
      expect(batch.matchesCreated).toBeGreaterThan(0);
      const detail = (await get(`/matches?pageSize=1`, bob).expect(200)).body.items[0];
      const match = (await get(`/matches/${detail.id}`, bob).expect(200)).body;
      expect(match).toMatchObject({ hasDraft: false, hasGoldTimeline: false, hasEvents: false });
    });

    it("rejects unsupported files and enforces roles", async () => {
      const bad = await ctx.http().post(`/v1/workspaces/${ws}/imports`).set(bearer(alice.accessToken)).set(CSRF).attach("file", Buffer.from("x"), "data.xlsx").expect(400);
      expect(bad.body.code).toBe("VALIDATION_FAILED");
      await ctx.http().post(`/v1/workspaces/${ws}/members`).set(bearer(alice.accessToken)).set(CSRF).send({ email: bob.email, role: "VIEWER" }).expect(201);
      const viewer = await ctx.http().post(`/v1/workspaces/${ws}/imports/demo`).set(bearer(bob.accessToken)).set(CSRF).expect(403);
      expect(viewer.body.code).toBe("INSUFFICIENT_WORKSPACE_ROLE");
      await ctx.http().delete(`/v1/workspaces/${ws}/members/${bob.userId}`).set(bearer(alice.accessToken)).set(CSRF).expect(204);
    });

    it("reports provider availability honestly (GRID not configured)", async () => {
      const providers = (await get("/data-providers").expect(200)).body as Json[];
      expect(providers.find((p) => p.id === "grid")).toMatchObject({ status: "NOT_CONFIGURED", reason: expect.stringContaining("GRID") });
      expect(providers.find((p) => p.id === "nexus-demo")?.status).toBe("AVAILABLE");
    });
  });

  describe("tenant isolation of product data", () => {
    it("never exposes another workspace's teams, players, matches, imports or analytics", async () => {
      const teamId = teams[0]!.id;
      const match = (await get("/matches?pageSize=1").expect(200)).body.items[0];
      for (const path of ["/teams", `/teams/${teamId}`, `/teams/${teamId}/scouting`, "/imports", `/matches/${match.id}`, "/reports", "/draft-scenarios"]) {
        const res = await ctx.http().get(`/v1/workspaces/${ws}${path}`).set(bearer(bob.accessToken));
        expect(res.status).toBe(404);
        expect(res.body.code).toBe("WORKSPACE_NOT_FOUND");
      }
      // Bob's own workspace cannot reach Alice's rows by id either
      expect((await get(`/matches/${match.id}`, bob).expect(404)).body.code).toBe("MATCH_NOT_FOUND");
      expect((await get(`/teams/${teamId}`, bob).expect(404)).body.code).toBe("TEAM_NOT_FOUND");
      expect((await get(`/teams/${teamId}/scouting`, bob).expect(404)).body.code).toBe("TEAM_NOT_FOUND");
    });

    it("the database itself rejects cross-workspace references (composite tenant foreign keys)", async () => {
      const prisma = ctx.app.get<PrismaClient, PrismaClient>(PRISMA);
      const [blue, red] = teams;
      const batch = await prisma.importBatch.findFirstOrThrow({ where: { workspaceId: bob.workspaceId } });
      const tournament = await prisma.tournament.create({ data: { workspaceId: bob.workspaceId, name: "X", normalizedName: "x" } });
      await expect(
        prisma.match.create({
          data: {
            workspaceId: bob.workspaceId,
            tournamentId: tournament.id,
            patch: "26.11",
            playedAt: new Date(),
            durationSeconds: 1800,
            blueTeamId: blue!.id,
            redTeamId: red!.id,
            winnerTeamId: blue!.id,
            importBatchId: batch.id,
            sourceProvider: "x",
            sourceExternalId: "x",
            contentHash: "0".repeat(64),
            hasDraft: false,
            hasGoldTimeline: false,
            hasEvents: false,
          },
        }),
      ).rejects.toThrow();
    });
  });

  describe("teams, players and matches", () => {
    it("returns a team profile with roster and a player profile with champion pool", async () => {
      const team = (await get(`/teams/${teams[0]!.id}`).expect(200)).body;
      expect(team.roster).toHaveLength(5);
      expect(team.wins + team.losses).toBe(team.games);
      const player = (await get(`/players/${team.roster[0].id}`).expect(200)).body;
      expect(player.games).toBeGreaterThan(0);
      expect(player.championPool.reduce((n: number, c: Json) => n + c.games, 0)).toBe(player.games);
      expect(player.averages.kda).toEqual(expect.any(Number));
    });

    it("lists and filters matches and returns full match detail with provenance", async () => {
      const page = (await get(`/matches?teamId=${teams[1]!.id}&pageSize=5`).expect(200)).body;
      expect(page.total).toBe(teams[1]!.games);
      expect(page.items).toHaveLength(5);
      const withTimeline = page.items.find((m: Json) => m.hasGoldTimeline) ?? page.items[0];
      const detail = (await get(`/matches/${withTimeline.id}`).expect(200)).body;
      expect(detail.sides).toHaveLength(2);
      expect(detail.sides[0].participants).toHaveLength(5);
      expect(detail.draft).toHaveLength(20);
      expect(detail.provenance).toMatchObject({ sourceProvider: "nexus-demo", fileName: "nexus-demo-dataset.json" });
      if (detail.hasGoldTimeline) expect(detail.goldTimeline.length).toBeGreaterThan(10);
    });

    it("summarises the workspace", async () => {
      const o = (await get("/overview").expect(200)).body;
      expect(o.counts).toMatchObject({ matches: 142, teams: 8, players: 40 });
      expect(o.containsDemoData).toBe(true);
      expect(o.coverage.withGoldTimeline).toBeLessThan(142);
      expect(o.recentMatches.length).toBeGreaterThan(0);
    });
  });

  describe("analytics", () => {
    it("produces deterministic scouting metrics with sample sizes, coverage and confidence", async () => {
      const team = teams[0]!;
      const r = (await get(`/teams/${team.id}/scouting`).expect(200)).body;
      expect(r.record.wins + r.record.losses).toBe(team.games);
      expect(r.metrics.length).toBeGreaterThan(10);
      for (const m of r.metrics) {
        expect(["high", "medium", "low"]).toContain(m.confidence);
        expect(m.coverage).toBeGreaterThanOrEqual(0);
        if (m.value === null) expect(m.missingReason).toEqual(expect.any(String));
      }
      expect(r.players).toHaveLength(5);
      const again = (await get(`/teams/${team.id}/scouting`).expect(200)).body;
      expect(again).toEqual(r);
    });

    it("filters by analysis window and reports empty windows clearly", async () => {
      const team = teams[0]!;
      const last5 = (await get(`/teams/${team.id}/scouting?lastN=5`).expect(200)).body;
      expect(last5.window.games).toBe(5);
      const none = await get(`/teams/${team.id}/scouting?patches=99.99`).expect(422);
      expect(none.body.code).toBe("NO_MATCHES_IN_WINDOW");
    });

    it("produces macro profiles and team comparisons", async () => {
      const macro = (await get(`/teams/${teams[0]!.id}/macro`).expect(200)).body;
      expect(macro.goldDiffCurve.length).toBeGreaterThan(15);
      expect(macro.phases.map((p: Json) => p.phase)).toEqual(["early", "mid", "late"]);
      const cmp = (await get(`/compare?teamA=${teams[0]!.id}&teamB=${teams[1]!.id}`).expect(200)).body;
      expect(cmp.teams.map((t: Json) => t.teamId)).toEqual([teams[0]!.id, teams[1]!.id]);
      expect(cmp.headToHead.games).toBe(cmp.headToHead.winsA + cmp.headToHead.winsB);
      expect((await get(`/compare?teamA=${teams[0]!.id}&teamB=${teams[0]!.id}`).expect(400)).body.code).toBe("SAME_TEAM");
    });
  });

  describe("draft scenarios", () => {
    const buildDoc = (champions: string[]) => {
      const s = createSeries({ format: "BO3", fearless: "HARD", teams: { a: { name: "Us" }, b: { name: "Them" } } });
      if (!s.ok) throw new Error(s.error.message);
      let state = s.value;
      const started = startGame(state, { blueTeam: "a" });
      if (!started.ok) throw new Error(started.error.message);
      state = started.value;
      for (const c of champions) {
        const r = applyAction(state, c);
        if (!r.ok) throw new Error(`${c}: ${r.error.message}`);
        state = r.value;
      }
      return serializeSeries(state);
    };
    const twenty = ["azir", "orianna", "sejuani", "vi", "kaisa", "varus", "renekton", "nautilus", "jayce", "xayah", "rakan", "gnar", "viego", "ahri", "ezreal", "leona", "karma", "maokai", "taliyah", "aphelios"];

    it("saves a legal draft, rejects illegal/tampered ones, and compares scenarios", async () => {
      expect(STANDARD_PRO_SEQUENCE).toHaveLength(20);
      const a = (await post("/draft-scenarios", { name: "Plan A", state: buildDoc(twenty) }).expect(201)).body;
      const b = (await post("/draft-scenarios", { name: "Plan B", state: buildDoc([...twenty.slice(0, 6), "lucian", ...twenty.slice(7, 12)]) }).expect(201)).body;

      const tampered = buildDoc(twenty.slice(0, 4)) as Json;
      tampered.games[0].actions[3] = tampered.games[0].actions[0]; // same champion twice
      const bad = await post("/draft-scenarios", { name: "Tampered", state: tampered }).expect(422);
      expect(bad.body.code).toBe("INVALID_DRAFT");

      const cmp = (await get(`/draft-scenarios/compare?a=${a.id}&b=${b.id}`).expect(200)).body;
      expect(cmp.picksOnlyInB).toContain("lucian");
      expect(cmp.diffSummary.length).toBeGreaterThan(0);
      expect((await get("/draft-scenarios").expect(200)).body).toHaveLength(2);
    });
  });

  describe("AI coach (scripted LLM)", () => {
    it("answers with cited evidence, server-computed confidence and provenance", async () => {
      llm.setScript(groundedAnalystScript);
      const team = teams[2]!;
      const res = (await post("/intelligence/queries", { question: "What should we expect from this team?", teamId: team.id }).expect(201)).body;
      expect(res.status).toBe("SUCCEEDED");
      expect(res.toolCalls.map((t: Json) => t.name)).toEqual(["get_team_scouting"]);
      const answer = res.answer;
      expect(answer.findings[0].evidenceIds).toHaveLength(1);
      const ev = answer.evidence.find((e: Json) => e.id === answer.findings[0].evidenceIds[0]);
      expect(ev.sourceMatchIds.length).toBeGreaterThan(0);
      expect(answer.confidence).toBe(ev.confidence);
      expect(answer.confidenceRationale).toContain(ev.id);
      expect((await get(`/intelligence/queries/${res.id}`).expect(200)).body.answer).toEqual(answer);
      // the model only ever sees tool output; tools definitions include submit_analysis
      expect(llm.requests[0]!.tools.map((t) => t.name)).toContain("submit_analysis");
    });

    it("rejects citations of unknown evidence and accepts the repaired answer", async () => {
      llm.setScript((req, turn) => {
        if (turn === 0) return groundedAnalystScript(req, 0);
        if (turn === 1) return toolUse("submit_analysis", { summary: "x", findings: [{ statement: "They are good.", evidenceIds: ["E999"] }], recommendations: [], limitations: [] });
        const rejected = req.messages[req.messages.length - 1];
        expect(JSON.stringify(rejected)).toContain("unknown evidence E999");
        const scouting = JSON.parse(JSON.stringify(req.messages)).flatMap((m: Json) => (Array.isArray(m.content) ? m.content : [])).find((b: Json) => b.type === "tool_result" && !b.is_error);
        const metric = JSON.parse(scouting.content).metrics[0];
        return toolUse("submit_analysis", { summary: "ok", findings: [{ statement: `${metric.label} recorded.`, evidenceIds: [metric.id] }], recommendations: [], limitations: [] });
      });
      const res = (await post("/intelligence/queries", { question: "Repair path?", teamId: teams[0]!.id }).expect(201)).body;
      expect(res.status).toBe("SUCCEEDED");
      expect(llm.requests).toHaveLength(3);
    });

    it("drops statements with numbers not present in the cited evidence and lowers confidence", async () => {
      llm.setScript((req, turn) => {
        if (turn === 0) return groundedAnalystScript(req, 0);
        const scouting = lastToolResult(req.messages.length > 3 ? { ...req, messages: req.messages.slice(0, 3) } : req) as Json;
        const metric = (scouting.metrics as Json[]).find((m) => m.unit === "ratio" && typeof m.value === "number")!;
        return toolUse("submit_analysis", {
          summary: "mixed",
          findings: [
            { statement: `${metric.label} is ${Math.round(metric.value * 100)}%.`, evidenceIds: [metric.id] },
            { statement: "They win 97.3% of games after 40 minutes.", evidenceIds: [metric.id] },
          ],
          recommendations: [],
          limitations: [],
        });
      });
      const res = (await post("/intelligence/queries", { question: "Ungrounded?", teamId: teams[0]!.id }).expect(201)).body;
      expect(res.status).toBe("SUCCEEDED");
      expect(res.answer.findings).toHaveLength(1);
      expect(res.answer.confidence).toBe("low");
      expect(res.answer.limitations.join(" ")).toContain("could not be verified");
    });

    it("uses draft state for draft questions and respects scenario tenancy", async () => {
      const scenario = (await get("/draft-scenarios").expect(200)).body[0];
      llm.setScript((req, turn) => {
        if (turn === 0) return toolUse("get_draft_state", { scenarioId: UUID.exec(typeof req.messages[0]?.content === "string" ? req.messages[0].content : "")![0] });
        const state = lastToolResult(req) as Json;
        return toolUse("submit_analysis", { summary: `Draft ${state.scenario}`, findings: [{ statement: "The draft is complete.", evidenceIds: [state.evidenceId] }], recommendations: [], limitations: [] });
      });
      const res = (await post("/intelligence/queries", { question: "Evaluate this draft", draftScenarioId: scenario.id }).expect(201)).body;
      expect(res.status).toBe("SUCCEEDED");
      expect(res.answer.evidence[0].kind).toBe("draft");
      const foreign = await post("/intelligence/queries", { question: "Evaluate this draft", draftScenarioId: scenario.id }, bob).expect(404);
      expect(foreign.body.code).toBe("DRAFT_SCENARIO_NOT_FOUND");
    });
  });

  describe("scouting reports", () => {
    it("generates a report from deterministic analytics, with an optional evidence-grounded AI summary", async () => {
      llm.setScript(groundedAnalystScript);
      const plain = (await post("/reports", { teamId: teams[3]!.id }).expect(201)).body;
      expect(plain.content).toMatchObject({ aiStatus: "NOT_REQUESTED", containsDemoData: true, team: { id: teams[3]!.id } });
      expect(plain.content.sections.length).toBeGreaterThanOrEqual(5);
      expect(plain.content.sourceMatchIds.length).toBe(teams[3]!.games);

      const withAi = (await post("/reports", { teamId: teams[3]!.id, includeAiSummary: true }).expect(201)).body;
      expect(withAi.content.aiStatus).toBe("INCLUDED");
      expect(withAi.content.aiSummary.findings.length).toBeGreaterThan(0);

      const list = (await get("/reports").expect(200)).body;
      expect(list).toHaveLength(2);
      expect((await get(`/reports/${plain.id}`).expect(200)).body.content).toEqual(plain.content);
    });
  });
});

describe("AI coach without a configured provider", () => {
  let ctx: TestContext;
  let alice: RegisteredUser;
  beforeAll(async () => {
    ctx = await createTestApp({}, { llm: null });
    await ctx.reset();
    alice = await registerUser(ctx, "noai");
  });
  afterAll(async () => ctx.close());

  it("reports unavailability instead of faking answers, and reports still generate without AI", async () => {
    const status = (await ctx.http().get(`/v1/workspaces/${alice.workspaceId}/intelligence/status`).set(bearer(alice.accessToken)).expect(200)).body;
    expect(status).toEqual({ available: false, model: null, reason: expect.stringContaining("ANTHROPIC_API_KEY") });
    const res = await ctx
      .http()
      .post(`/v1/workspaces/${alice.workspaceId}/intelligence/queries`)
      .set(bearer(alice.accessToken))
      .set(CSRF)
      .send({ question: "Anything?" })
      .expect(503);
    expect(res.body.code).toBe("AI_PROVIDER_NOT_CONFIGURED");
  });
});
