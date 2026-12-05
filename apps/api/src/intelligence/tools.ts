import { Injectable } from "@nestjs/common";
import { availability, championName, currentGame, currentStep, lockedChampions, seriesScore } from "@nexus/draft-engine";
import { z } from "zod";
import { AnalyticsService } from "../analytics/analytics.service";
import { AppError } from "../common/errors/app-error";
import { toOpenApi } from "../common/validation/zod";
import { CompetitiveService } from "../competitive/competitive.service";
import { DraftService } from "../draft/draft.service";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import type { EvidenceRegistry } from "./evidence";
import type { LlmTool } from "./llm/llm-client";

const windowFields = {
  patches: z.array(z.string().max(16)).max(10).optional().describe("Restrict to these patches, e.g. [\"26.11\"]"),
  lastN: z.number().int().min(1).max(200).optional().describe("Only the most recent N games"),
};

export const toolInputSchemas = {
  find_teams: z.object({ query: z.string().max(80).optional().describe("Case-insensitive name filter; omit to list all teams") }),
  get_team_scouting: z.object({ teamId: z.uuid(), ...windowFields }),
  get_team_macro: z.object({ teamId: z.uuid(), ...windowFields }),
  compare_teams: z.object({ teamA: z.uuid(), teamB: z.uuid(), ...windowFields }),
  get_draft_state: z.object({ scenarioId: z.uuid() }),
} as const;

export const submitAnalysisSchema = z.object({
  summary: z.string().min(1).max(1500),
  findings: z.array(z.object({ statement: z.string().min(1).max(600), evidenceIds: z.array(z.string()).min(1) })).max(8),
  recommendations: z
    .array(z.object({ action: z.string().min(1).max(300), rationale: z.string().min(1).max(600), evidenceIds: z.array(z.string()).min(1) }))
    .max(6),
  limitations: z.array(z.string().max(400)).max(8),
});
export type SubmittedAnalysis = z.infer<typeof submitAnalysisSchema>;

type ToolName = keyof typeof toolInputSchemas;
const TOOL_NAMES: ToolName[] = ["find_teams", "get_team_scouting", "get_team_macro", "compare_teams", "get_draft_state"];
const DESCRIPTIONS: Record<ToolName | "submit_analysis", string> = {
  find_teams: "List teams in the workspace with their game counts and records. Use it to resolve team names to ids.",
  get_team_scouting:
    "Deterministic scouting metrics for one team: win rates by side, objective control, gold differentials, tempo, player stats, champion usage and draft tendencies. Every value comes with an evidence id.",
  get_team_macro: "Macro profile for one team: per-minute gold-difference curve, objective timing distributions and early/mid/late phase metrics.",
  compare_teams: "Side-by-side metrics for two teams plus their head-to-head record.",
  get_draft_state:
    "Current state of a saved draft scenario: series score, picks and bans so far, the next step, and champions locked by Fearless rules for each team.",
  submit_analysis: "Submit the final answer. Must be called exactly once, at the end. Cite evidence ids for every finding and recommendation.",
};

export function toolDefinitions(): LlmTool[] {
  const defs = TOOL_NAMES.map((name) => ({
    name,
    description: DESCRIPTIONS[name],
    inputSchema: toOpenApi(toolInputSchemas[name], "input"),
  }));
  return [...defs, { name: "submit_analysis", description: DESCRIPTIONS.submit_analysis, inputSchema: toOpenApi(submitAnalysisSchema, "input") }];
}

const pct = (v: number | null) => (v === null ? null : Math.round(v * 1000) / 1000);

/**
 * Executes tools against tenant-scoped services. Results returned to the model are compact and carry
 * evidence ids; the full evidence items live in the registry and are attached to the answer server-side.
 */
@Injectable()
export class ToolExecutor {
  constructor(
    private readonly competitive: CompetitiveService,
    private readonly analytics: AnalyticsService,
    private readonly drafts: DraftService,
  ) {}

  async execute(scope: WorkspaceScope, name: string, rawInput: unknown, evidence: EvidenceRegistry): Promise<{ result: unknown; evidenceIds: string[] }> {
    const before = new Set(evidence.all().map((e) => e.id));
    const result = await this.run(scope, name, rawInput, evidence);
    return { result, evidenceIds: evidence.all().map((e) => e.id).filter((id) => !before.has(id)) };
  }

  private async run(scope: WorkspaceScope, name: string, rawInput: unknown, ev: EvidenceRegistry): Promise<unknown> {
    switch (name) {
      case "find_teams": {
        const input = toolInputSchemas.find_teams.parse(rawInput);
        const q = input.query?.toLowerCase();
        const teams = (await this.competitive.teams(scope)).filter((t) => !q || t.name.toLowerCase().includes(q) || t.shortName?.toLowerCase().includes(q));
        return teams.map((t) => ({
          teamId: t.id,
          name: t.name,
          demoData: t.isDemo,
          record: { evidenceId: ev.add({ kind: "metric", label: "Games won", subject: t.name, value: t.wins, unit: "count", sampleSize: t.games, coverage: 1, confidence: null, sourceMatchIds: [], metricId: "record.wins" }), wins: t.wins, losses: t.losses },
          patches: t.patches,
        }));
      }
      case "get_team_scouting": {
        const input = toolInputSchemas.get_team_scouting.parse(rawInput);
        const r = await this.analytics.scouting(scope, input.teamId, { patches: input.patches ?? [], lastN: input.lastN });
        return {
          team: r.teamName,
          window: r.window,
          record: r.record,
          metrics: r.metrics.map((m) => ({ id: ev.addMetric(r.teamName, m), label: m.label, value: pct(m.value), unit: m.unit, n: m.sampleSize, confidence: m.confidence, missing: m.missingReason ?? undefined })),
          players: r.players.map((p) => ({
            handle: p.handle,
            role: p.role,
            games: p.games,
            metrics: p.metrics.map((m) => ({ id: ev.addMetric(`${p.handle} (${p.role}, ${r.teamName})`, m), label: m.label, value: pct(m.value), unit: m.unit, n: m.sampleSize })),
            topChampions: p.championPool.slice(0, 4),
          })),
          topChampions: r.champions.slice(0, 12).map((c) => ({
            id: ev.add({ kind: "draft", label: `Champion usage: ${c.champion}`, subject: r.teamName, value: c.picks, unit: "count", sampleSize: r.window.games, coverage: 1, confidence: null, sourceMatchIds: [], metricId: `draft.picks.${c.champion}` }),
            champion: c.champion,
            picks: c.picks,
            wins: c.wins,
            bansAgainst: c.bansAgainst,
          })),
          draft: {
            firstPickPriority: r.draft.firstPickPriority.slice(0, 6),
            bansAgainst: r.draft.bansAgainst.slice(0, 8),
            bansBy: r.draft.bansBy.slice(0, 8),
          },
        };
      }
      case "get_team_macro": {
        const input = toolInputSchemas.get_team_macro.parse(rawInput);
        const team = await this.competitive.assertTeam(scope, input.teamId);
        const r = await this.analytics.macro(scope, input.teamId, { patches: input.patches ?? [], lastN: input.lastN });
        return {
          team: team.name,
          metrics: r.metrics.map((m) => ({ id: ev.addMetric(team.name, m), label: m.label, value: pct(m.value), unit: m.unit, n: m.sampleSize })),
          phases: r.phases.map((p) => ({
            phase: p.phase,
            definition: p.definition,
            metrics: p.metrics.map((m) => ({ id: ev.addMetric(`${team.name} — ${p.phase} game`, m), label: m.label, value: pct(m.value), unit: m.unit, n: m.sampleSize })),
          })),
          objectiveTimings: r.objectiveTimings.map((o) => ({
            id: ev.add({ kind: "metric", label: `First ${o.type.toLowerCase()} timing (median seconds)`, subject: team.name, value: o.medianSeconds, unit: "seconds", sampleSize: o.n, coverage: null, confidence: o.n >= 10 ? "high" : o.n >= 5 ? "medium" : "low", sourceMatchIds: [], metricId: `macro.timing.${o.type}` }),
            type: o.type,
            medianSeconds: o.medianSeconds,
            controlRate: pct(o.controlRate),
            n: o.n,
          })),
          goldDiffAt: r.goldDiffCurve.filter((p) => [10, 15, 20, 25].includes(p.minute)).map((p) => ({ minute: p.minute, mean: Math.round(p.mean), n: p.n })),
        };
      }
      case "compare_teams": {
        const input = toolInputSchemas.compare_teams.parse(rawInput);
        const r = await this.analytics.compare(scope, input.teamA, input.teamB, { patches: input.patches ?? [], lastN: input.lastN });
        return {
          teams: r.teams.map((t) => ({ team: t.teamName, metrics: t.metrics.map((m) => ({ id: ev.addMetric(t.teamName, m), label: m.label, value: pct(m.value), unit: m.unit, n: m.sampleSize })) })),
          headToHead: {
            id: ev.add({ kind: "comparison", label: "Head-to-head wins (first team)", subject: r.teams.map((t) => t.teamName).join(" vs "), value: r.headToHead.winsA, unit: "count", sampleSize: r.headToHead.games, coverage: 1, confidence: r.headToHead.games >= 10 ? "high" : r.headToHead.games >= 5 ? "medium" : "low", sourceMatchIds: r.headToHead.matchIds, metricId: "h2h.wins" }),
            ...r.headToHead,
          },
        };
      }
      case "get_draft_state": {
        const input = toolInputSchemas.get_draft_state.parse(rawInput);
        const { name: scenarioName, series } = await this.drafts.loadSeries(scope, input.scenarioId);
        const game = currentGame(series);
        const step = currentStep(series);
        const score = seriesScore(series);
        const teamNames = series.config.teams;
        const locks = { a: lockedChampions(series, "a"), b: lockedChampions(series, "b") };
        const available = step ? availability(series, step.side, step.action).filter((c) => c.available).length : null;
        const actions = game?.actions.map((a) => `${a.side} ${a.action} ${championName(a.championId)}`) ?? [];
        const stateId = ev.add({
          kind: "draft",
          label: `Draft state of "${scenarioName}"`,
          subject: `${teamNames.a.name} vs ${teamNames.b.name}`,
          value: actions.join("; ") || "no actions yet",
          unit: null,
          sampleSize: null,
          coverage: null,
          confidence: null,
          sourceMatchIds: [],
          metricId: null,
        });
        return {
          evidenceId: stateId,
          scenario: scenarioName,
          format: series.config.format,
          fearless: series.config.fearless,
          score: { [teamNames.a.name]: score.a, [teamNames.b.name]: score.b },
          currentGame: game
            ? { blue: teamNames[game.blueTeam].name, red: teamNames[game.redTeam].name, actions, nextStep: step ? { side: step.side, action: step.action } : "draft complete" }
            : "no game in progress",
          fearlessLocked: {
            [teamNames.a.name]: locks.a.byTeam.map(championName),
            [teamNames.b.name]: locks.b.byTeam.map(championName),
          },
          championsAvailableForNextStep: available,
        };
      }
      default:
        throw new AppError(400, "UNKNOWN_TOOL", `Unknown tool: ${name}`);
    }
  }
}
