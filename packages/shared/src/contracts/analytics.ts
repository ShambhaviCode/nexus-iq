import { z } from "zod";

/** Mirrors docs/architecture/ANALYTICS_CONTRACT.md. The API validates every analytics response with these. */

export const sideSchema = z.enum(["BLUE", "RED"]);
export type Side = z.infer<typeof sideSchema>;
export const playerRoleSchema = z.enum(["TOP", "JUNGLE", "MID", "BOTTOM", "SUPPORT"]);
export type PlayerRole = z.infer<typeof playerRoleSchema>;
export const confidenceSchema = z.enum(["high", "medium", "low"]);
export type Confidence = z.infer<typeof confidenceSchema>;
export const eventTypeSchema = z.enum(["KILL", "TOWER", "INHIBITOR", "DRAGON", "ELDER", "HERALD", "VOID_GRUBS", "BARON"]);

const int = z.number().int();
const nInt = int.nullable().optional();
const nBool = z.boolean().nullable().optional();

export const canonicalPlayerSchema = z.object({
  playerId: z.string().nullable().optional(),
  handle: z.string().min(1),
  role: playerRoleSchema,
  champion: z.string().min(1),
  kills: int.min(0),
  deaths: int.min(0),
  assists: int.min(0),
  cs: nInt,
  gold: nInt,
  damageToChampions: nInt,
  visionScore: nInt,
  csAt10: nInt,
  goldAt10: nInt,
});

export const canonicalTeamStatsSchema = z.object({
  kills: nInt,
  deaths: nInt,
  towers: nInt,
  inhibitors: nInt,
  dragons: nInt,
  heralds: nInt,
  voidGrubs: nInt,
  barons: nInt,
  elders: nInt,
  firstBlood: nBool,
  firstTower: nBool,
  firstDragon: nBool,
  firstHerald: nBool,
  firstBaron: nBool,
  goldAt10: nInt,
  goldAt15: nInt,
  goldAt20: nInt,
  totalGold: nInt,
});

export const canonicalTeamSchema = z.object({
  side: sideSchema,
  teamId: z.string().nullable().optional(),
  name: z.string().min(1),
  shortName: z.string().nullable().optional(),
  won: z.boolean(),
  stats: canonicalTeamStatsSchema,
  players: z.array(canonicalPlayerSchema),
  bans: z.array(z.string()).nullable().optional(),
});

export const canonicalMatchSchema = z.object({
  id: z.string().nullable().optional(),
  externalId: z.string().min(1),
  tournament: z.object({ name: z.string(), season: z.string().nullable().optional(), region: z.string().nullable().optional() }),
  series: z
    .object({ externalId: z.string(), format: z.enum(["BO1", "BO3", "BO5"]), gameNumber: int.min(1).max(5) })
    .nullable()
    .optional(),
  patch: z.string(),
  playedAt: z.string(),
  durationSeconds: int.positive(),
  teams: z.array(canonicalTeamSchema).length(2),
  draft: z
    .array(z.object({ sequence: int, side: sideSchema, action: z.enum(["BAN", "PICK"]), champion: z.string() }))
    .nullable()
    .optional(),
  goldTimeline: z.array(z.object({ minute: int.min(0), blue: int, red: int })).nullable().optional(),
  events: z
    .array(
      z.object({
        timestampSeconds: int.min(0),
        type: eventTypeSchema,
        side: sideSchema,
        subtype: z.string().nullable().optional(),
        count: nInt,
      }),
    )
    .nullable()
    .optional(),
});
export type CanonicalMatch = z.infer<typeof canonicalMatchSchema>;

export const qualityIssueSchema = z.object({
  severity: z.enum(["error", "warning", "info"]),
  code: z.string(),
  message: z.string(),
  path: z.string(),
  matchExternalId: z.string().nullable().optional(),
});
export type QualityIssue = z.infer<typeof qualityIssueSchema>;

export const normalizeResponseSchema = z.object({
  dataset: z
    .object({
      name: z.string().nullable().optional(),
      demo: z.boolean().nullable().optional(),
      source: z.string().nullable().optional(),
      generatedAt: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
  matches: z.array(canonicalMatchSchema),
  issues: z.array(qualityIssueSchema),
  summary: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type NormalizeResponse = z.infer<typeof normalizeResponseSchema>;

export const metricResultSchema = z.object({
  metricId: z.string(),
  version: int,
  label: z.string(),
  value: z.number().nullable(),
  unit: z.string(),
  sampleSize: int,
  coverage: z.number(),
  confidence: confidenceSchema,
  sourceMatchIds: z.array(z.string()),
  missingReason: z.string().nullable().optional(),
  detail: z.record(z.string(), z.unknown()).nullable().optional(),
});
export type MetricResult = z.infer<typeof metricResultSchema>;

export const metricDefinitionSchema = z.object({
  metricId: z.string(),
  version: int,
  label: z.string(),
  definition: z.string(),
  inputs: z.array(z.string()),
  method: z.string(),
  unit: z.string(),
  missingData: z.string(),
  reliability: z.enum(["stable", "experimental"]),
});
export type MetricDefinition = z.infer<typeof metricDefinitionSchema>;

const countedChampion = z.object({ champion: z.string(), count: int });

export const teamScoutingReportSchema = z.object({
  teamId: z.string(),
  teamName: z.string(),
  window: z.object({ games: int, from: z.string().nullable().optional(), to: z.string().nullable().optional(), patches: z.array(z.string()) }),
  record: z.object({ wins: int, losses: int }),
  metrics: z.array(metricResultSchema),
  players: z.array(
    z.object({
      playerId: z.string().nullable().optional(),
      handle: z.string(),
      role: z.string(),
      games: int,
      metrics: z.array(metricResultSchema),
      championPool: z.array(z.object({ champion: z.string(), games: int, wins: int })),
    }),
  ),
  champions: z.array(
    z.object({ champion: z.string(), picks: int, wins: int, bansBy: int, bansAgainst: int, roles: z.array(z.string()) }),
  ),
  draft: z.object({
    firstPickPriority: z.array(countedChampion),
    blueSidePicks: z.array(countedChampion),
    redSidePicks: z.array(countedChampion),
    bansBy: z.array(countedChampion),
    bansAgainst: z.array(countedChampion),
  }),
  recentMatches: z.array(
    z.object({
      matchId: z.string(),
      opponent: z.string(),
      side: sideSchema,
      won: z.boolean(),
      durationSeconds: int,
      playedAt: z.string(),
      goldDiffAt15: z.number().nullable().optional(),
    }),
  ),
});
export type TeamScoutingReport = z.infer<typeof teamScoutingReportSchema>;

export const teamMacroReportSchema = z.object({
  teamId: z.string(),
  goldDiffCurve: z.array(z.object({ minute: int, mean: z.number(), lower: z.number().nullable(), upper: z.number().nullable(), n: int })),
  objectiveTimings: z.array(
    z.object({
      type: z.string(),
      medianSeconds: z.number().nullable(),
      p25: z.number().nullable(),
      p75: z.number().nullable(),
      n: int,
      controlRate: z.number().nullable(),
    }),
  ),
  phases: z.array(z.object({ phase: z.enum(["early", "mid", "late"]), definition: z.string(), metrics: z.array(metricResultSchema) })),
  metrics: z.array(metricResultSchema),
});
export type TeamMacroReport = z.infer<typeof teamMacroReportSchema>;

export const teamComparisonSchema = z.object({
  teams: z.array(z.object({ teamId: z.string(), teamName: z.string(), metrics: z.array(metricResultSchema) })),
  headToHead: z.object({ games: int, winsA: int, winsB: int, matchIds: z.array(z.string()) }),
});
export type TeamComparison = z.infer<typeof teamComparisonSchema>;
