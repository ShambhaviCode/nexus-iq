import { z } from "zod";
import {
  confidenceSchema,
  metricResultSchema,
  playerRoleSchema,
  sideSchema,
} from "./analytics";

// ── Teams, players, matches ─────────────────────────────────────────────────

export const teamSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  shortName: z.string().nullable(),
  isDemo: z.boolean(),
  games: z.number().int(),
  wins: z.number().int(),
  losses: z.number().int(),
  lastPlayedAt: z.iso.datetime().nullable(),
  patches: z.array(z.string()),
});
export type TeamSummary = z.infer<typeof teamSummarySchema>;

export const rosterPlayerSchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  primaryRole: playerRoleSchema,
  games: z.number().int(),
});

export const teamDetailSchema = teamSummarySchema.extend({ roster: z.array(rosterPlayerSchema) });
export type TeamDetail = z.infer<typeof teamDetailSchema>;

export const playerSummarySchema = z.object({
  id: z.uuid(),
  handle: z.string(),
  primaryRole: playerRoleSchema,
  isDemo: z.boolean(),
  team: z.object({ id: z.uuid(), name: z.string(), shortName: z.string().nullable() }).nullable(),
  games: z.number().int(),
});
export type PlayerSummary = z.infer<typeof playerSummarySchema>;

export const playerGameSchema = z.object({
  matchId: z.uuid(),
  playedAt: z.iso.datetime(),
  patch: z.string(),
  opponent: z.string(),
  side: sideSchema,
  role: playerRoleSchema,
  champion: z.string(),
  won: z.boolean(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  cs: z.number().int().nullable(),
  gold: z.number().int().nullable(),
  damageToChampions: z.number().int().nullable(),
  visionScore: z.number().int().nullable(),
  durationSeconds: z.number().int(),
});

export const playerDetailSchema = playerSummarySchema.extend({
  championPool: z.array(z.object({ champion: z.string(), games: z.number().int(), wins: z.number().int(), kda: z.number().nullable() })),
  averages: z.object({
    kda: z.number().nullable(),
    csPerMinute: z.number().nullable(),
    damagePerMinute: z.number().nullable(),
    visionPerMinute: z.number().nullable(),
    winRate: z.number().nullable(),
    games: z.number().int(),
  }),
  recentGames: z.array(playerGameSchema),
});
export type PlayerDetail = z.infer<typeof playerDetailSchema>;

export const matchListItemSchema = z.object({
  id: z.uuid(),
  playedAt: z.iso.datetime(),
  patch: z.string(),
  durationSeconds: z.number().int(),
  tournament: z.string(),
  seriesFormat: z.enum(["BO1", "BO3", "BO5"]).nullable(),
  gameNumber: z.number().int().nullable(),
  blueTeam: z.object({ id: z.uuid(), name: z.string(), shortName: z.string().nullable() }),
  redTeam: z.object({ id: z.uuid(), name: z.string(), shortName: z.string().nullable() }),
  winnerTeamId: z.uuid(),
  isDemo: z.boolean(),
  hasGoldTimeline: z.boolean(),
  hasEvents: z.boolean(),
  hasDraft: z.boolean(),
});
export type MatchListItem = z.infer<typeof matchListItemSchema>;

const participantSchema = z.object({
  playerId: z.uuid(),
  handle: z.string(),
  role: playerRoleSchema,
  champion: z.string(),
  kills: z.number().int(),
  deaths: z.number().int(),
  assists: z.number().int(),
  cs: z.number().int().nullable(),
  gold: z.number().int().nullable(),
  damageToChampions: z.number().int().nullable(),
  visionScore: z.number().int().nullable(),
});

const matchSideSchema = z.object({
  side: sideSchema,
  teamId: z.uuid(),
  teamName: z.string(),
  won: z.boolean(),
  stats: z.record(z.string(), z.union([z.number(), z.boolean(), z.null()])),
  bans: z.array(z.string()),
  participants: z.array(participantSchema),
});

export const matchDetailSchema = matchListItemSchema.extend({
  sides: z.array(matchSideSchema),
  draft: z.array(z.object({ sequence: z.number().int(), side: sideSchema, action: z.enum(["BAN", "PICK"]), champion: z.string() })),
  events: z.array(
    z.object({
      timestampSeconds: z.number().int(),
      type: z.string(),
      side: sideSchema,
      subtype: z.string().nullable(),
      count: z.number().int().nullable(),
    }),
  ),
  goldTimeline: z.array(z.object({ minute: z.number().int(), blue: z.number().int(), red: z.number().int() })),
  provenance: z.object({
    importBatchId: z.uuid(),
    sourceProvider: z.string(),
    sourceExternalId: z.string(),
    fileName: z.string(),
    importedAt: z.iso.datetime(),
  }),
});
export type MatchDetail = z.infer<typeof matchDetailSchema>;

export const matchFilterQuerySchema = z.object({
  teamId: z.uuid().optional(),
  patch: z.string().max(16).optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});
export type MatchFilterQuery = z.infer<typeof matchFilterQuerySchema>;

/** Analysis window for scouting/macro/compare. Defaults: all games. */
export const analysisWindowQuerySchema = z.object({
  patches: z
    .string()
    .max(200)
    .optional()
    .transform((v) => (v ? v.split(",").map((p) => p.trim()).filter(Boolean) : [])),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  lastN: z.coerce.number().int().min(1).max(500).optional(),
});
export type AnalysisWindowQuery = z.infer<typeof analysisWindowQuerySchema>;

export const workspaceOverviewSchema = z.object({
  counts: z.object({ matches: z.number().int(), teams: z.number().int(), players: z.number().int(), tournaments: z.number().int() }),
  coverage: z.object({
    firstPlayedAt: z.iso.datetime().nullable(),
    lastPlayedAt: z.iso.datetime().nullable(),
    patches: z.array(z.object({ patch: z.string(), games: z.number().int() })),
    withGoldTimeline: z.number().int(),
    withEvents: z.number().int(),
    withDraft: z.number().int(),
  }),
  containsDemoData: z.boolean(),
  lastImport: z
    .object({ id: z.uuid(), status: z.string(), fileName: z.string(), createdAt: z.iso.datetime(), finishedAt: z.iso.datetime().nullable() })
    .nullable(),
  openIssues: z.object({ errors: z.number().int(), warnings: z.number().int() }),
  recentMatches: z.array(matchListItemSchema),
});
export type WorkspaceOverview = z.infer<typeof workspaceOverviewSchema>;

// ── Imports ─────────────────────────────────────────────────────────────────

export const importStatusSchema = z.enum(["PENDING", "PROCESSING", "COMPLETED", "COMPLETED_WITH_ERRORS", "FAILED"]);

export const importBatchSchema = z.object({
  id: z.uuid(),
  provider: z.string(),
  format: z.string(),
  fileName: z.string(),
  sizeBytes: z.number().int(),
  status: importStatusSchema,
  isDemo: z.boolean(),
  matchesCreated: z.number().int(),
  matchesUpdated: z.number().int(),
  matchesSkipped: z.number().int(),
  matchesFailed: z.number().int(),
  attempts: z.number().int(),
  errorMessage: z.string().nullable(),
  issueCounts: z.object({ errors: z.number().int(), warnings: z.number().int(), info: z.number().int() }),
  createdAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable(),
  finishedAt: z.iso.datetime().nullable(),
  duplicateOf: z.uuid().nullable().optional(),
});
export type ImportBatchDto = z.infer<typeof importBatchSchema>;

export const dataQualityIssueSchema = z.object({
  id: z.uuid(),
  severity: z.enum(["ERROR", "WARNING", "INFO"]),
  code: z.string(),
  message: z.string(),
  path: z.string(),
  matchExternalId: z.string().nullable(),
});

export const dataProviderSchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.enum(["AVAILABLE", "NOT_CONFIGURED"]),
  description: z.string(),
  reason: z.string().nullable(),
});
export type DataProviderDto = z.infer<typeof dataProviderSchema>;

/** Import official GRID series (Sky's The Limit hackathon file feeds) by team and/or event. */
export const gridImportRequestSchema = z
  .object({
    team: z.string().trim().min(2).max(80).optional(),
    event: z.string().trim().min(2).max(120).optional(),
    limit: z.number().int().min(1).max(60).default(20),
  })
  .refine((v) => v.team !== undefined || v.event !== undefined, { message: "Give a team or an event" });
export type GridImportRequest = z.infer<typeof gridImportRequestSchema>;

export const gridStatusSchema = z.object({
  available: z.boolean(),
  reason: z.string().nullable().optional(),
  seriesCount: z.number().int(),
  events: z.array(z.object({ event: z.string(), series: z.number().int() })),
});
export type GridStatusDto = z.infer<typeof gridStatusSchema>;

// ── Draft scenarios ─────────────────────────────────────────────────────────

export const draftScenarioSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  notes: z.string().nullable(),
  state: z.unknown(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type DraftScenarioDto = z.infer<typeof draftScenarioSchema>;

export const saveDraftScenarioRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  notes: z.string().max(4000).nullable().optional(),
  /** nexus.draft-series/v1 document; the API replays it through the engine and rejects illegal drafts. */
  state: z.unknown(),
});
export type SaveDraftScenarioRequest = z.infer<typeof saveDraftScenarioRequestSchema>;

// ── Intelligence ────────────────────────────────────────────────────────────

export const evidenceItemSchema = z.object({
  id: z.string(),
  kind: z.enum(["metric", "match", "draft", "comparison"]),
  label: z.string(),
  subject: z.string(),
  value: z.union([z.number(), z.string(), z.null()]),
  unit: z.string().nullable(),
  sampleSize: z.number().int().nullable(),
  coverage: z.number().nullable(),
  confidence: confidenceSchema.nullable(),
  sourceMatchIds: z.array(z.string()),
  metricId: z.string().nullable(),
});
export type EvidenceItem = z.infer<typeof evidenceItemSchema>;

export const intelligenceAnswerSchema = z.object({
  summary: z.string(),
  findings: z.array(z.object({ statement: z.string(), evidenceIds: z.array(z.string()).min(1) })),
  recommendations: z.array(z.object({ action: z.string(), rationale: z.string(), evidenceIds: z.array(z.string()).min(1) })),
  evidence: z.array(evidenceItemSchema),
  confidence: confidenceSchema,
  confidenceRationale: z.string(),
  limitations: z.array(z.string()),
});
export type IntelligenceAnswer = z.infer<typeof intelligenceAnswerSchema>;

export const askIntelligenceRequestSchema = z.object({
  question: z.string().trim().min(5).max(2000),
  teamId: z.uuid().optional(),
  opponentTeamId: z.uuid().optional(),
  draftScenarioId: z.uuid().optional(),
});
export type AskIntelligenceRequest = z.infer<typeof askIntelligenceRequestSchema>;

export const intelligenceQuerySchema = z.object({
  id: z.uuid(),
  question: z.string(),
  status: z.enum(["SUCCEEDED", "FAILED"]),
  answer: intelligenceAnswerSchema.nullable(),
  errorCode: z.string().nullable(),
  model: z.string(),
  promptVersion: z.string(),
  toolCalls: z.array(z.object({ name: z.string(), input: z.unknown(), evidenceIds: z.array(z.string()) })),
  latencyMs: z.number().int(),
  createdAt: z.iso.datetime(),
});
export type IntelligenceQueryDto = z.infer<typeof intelligenceQuerySchema>;

export const intelligenceStatusSchema = z.object({
  available: z.boolean(),
  model: z.string().nullable(),
  reason: z.string().nullable(),
});

// ── Reports ─────────────────────────────────────────────────────────────────

export const reportSectionSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(["metrics", "players", "draft", "macro", "narrative", "matches"]),
  body: z.string().nullable(),
  metrics: z.array(metricResultSchema),
  data: z.unknown().optional(),
});

export const reportContentSchema = z.object({
  schemaVersion: z.literal("nexus.report/v1"),
  team: z.object({ id: z.uuid(), name: z.string() }),
  window: z.object({ games: z.number().int(), from: z.string().nullable().optional(), to: z.string().nullable().optional(), patches: z.array(z.string()) }),
  containsDemoData: z.boolean(),
  generatedAt: z.iso.datetime(),
  sections: z.array(reportSectionSchema),
  aiSummary: intelligenceAnswerSchema.nullable(),
  aiStatus: z.enum(["INCLUDED", "NOT_REQUESTED", "NOT_CONFIGURED", "FAILED"]),
  sourceMatchIds: z.array(z.string()),
});
export type ReportContent = z.infer<typeof reportContentSchema>;

export const reportSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  kind: z.string(),
  teamId: z.uuid().nullable(),
  createdAt: z.iso.datetime(),
  content: reportContentSchema,
});
export type ReportDto = z.infer<typeof reportSchema>;

export const reportListItemSchema = reportSchema.omit({ content: true }).extend({ teamName: z.string().nullable(), containsDemoData: z.boolean() });

export const createReportRequestSchema = z.object({
  teamId: z.uuid(),
  title: z.string().trim().min(1).max(200).optional(),
  includeAiSummary: z.boolean().default(false),
  patches: z.array(z.string().max(16)).max(20).default([]),
  lastN: z.number().int().min(1).max(500).optional(),
});
export type CreateReportRequest = z.infer<typeof createReportRequestSchema>;
