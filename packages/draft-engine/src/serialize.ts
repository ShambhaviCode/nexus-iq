import { z } from "zod";
import { ROLES } from "./champions";
import {
  type SeriesState,
  type TeamKey,
  assignRole,
  applyAction,
  completeGame,
  createSeries,
  startGame,
} from "./engine";
import { FEARLESS_MODES, SERIES_FORMATS, SIDES, draftStepSchema } from "./formats";
import { type Result, err, ok } from "./result";

export const DRAFT_SERIES_SCHEMA_VERSION = "nexus.draft-series/v1";

const teamKey = z.enum(["a", "b"]);
const roleMap = z.partialRecord(z.enum(ROLES), z.string().min(1).max(40));

export const draftSeriesDocumentSchema = z.object({
  schemaVersion: z.literal(DRAFT_SERIES_SCHEMA_VERSION),
  config: z.object({
    format: z.enum(SERIES_FORMATS),
    fearless: z.enum(FEARLESS_MODES),
    sequence: z.array(draftStepSchema).max(30),
    teams: z.object({ a: z.object({ name: z.string().min(1).max(80) }), b: z.object({ name: z.string().min(1).max(80) }) }),
  }),
  games: z
    .array(
      z.object({
        blueTeam: teamKey,
        /** Champion ids in draft order; sides/actions are implied by config.sequence. */
        actions: z.array(z.string().min(1).max(40)).max(30),
        winner: teamKey.nullable(),
        roles: z.object({ BLUE: roleMap, RED: roleMap }),
      }),
    )
    .max(5),
});
export type DraftSeriesDocument = z.infer<typeof draftSeriesDocumentSchema>;

export function serializeSeries(series: SeriesState): DraftSeriesDocument {
  return {
    schemaVersion: DRAFT_SERIES_SCHEMA_VERSION,
    config: {
      format: series.config.format,
      fearless: series.config.fearless,
      sequence: series.config.sequence.map((s) => ({ side: s.side, action: s.action })),
      teams: { a: { name: series.config.teams.a.name }, b: { name: series.config.teams.b.name } },
    },
    games: series.games.map((g) => ({
      blueTeam: g.blueTeam,
      actions: g.actions.map((a) => a.championId),
      winner: g.winner,
      roles: { BLUE: { ...g.roles.BLUE }, RED: { ...g.roles.RED } },
    })),
  };
}

function withGame(message: string, gameIndex: number): string {
  return `Game ${gameIndex + 1}: ${message}`;
}

/**
 * Parses and validates a stored series document. Structure is checked with zod, then every game is
 * replayed through the engine, so any action that would be illegal (duplicate, fearless violation,
 * out-of-order result…) rejects the whole document.
 */
export function parseSeries(input: unknown): Result<SeriesState> {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      return err("INVALID_FORMAT", "Draft document is not valid JSON");
    }
  }
  const parsed = draftSeriesDocumentSchema.safeParse(raw);
  if (!parsed.success) {
    return err(
      "INVALID_FORMAT",
      `Invalid draft document: ${parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"} ${i.message}`).join("; ")}`,
    );
  }
  const doc = parsed.data;
  const created = createSeries(doc.config);
  if (!created.ok) return created;
  let series = created.value;

  for (const [index, game] of doc.games.entries()) {
    const started = startGame(series, { blueTeam: game.blueTeam });
    if (!started.ok) return err(started.error.code, withGame(started.error.message, index));
    series = started.value;
    for (const championId of game.actions) {
      const applied = applyAction(series, championId);
      if (!applied.ok) return err(applied.error.code, withGame(applied.error.message, index), championId);
      series = applied.value;
    }
    for (const side of SIDES) {
      for (const role of ROLES) {
        const championId = game.roles[side][role];
        if (championId === undefined) continue;
        const assigned = assignRole(series, index, side, championId, role);
        if (!assigned.ok) return err(assigned.error.code, withGame(assigned.error.message, index), championId);
        series = assigned.value;
      }
    }
    if (game.winner !== null) {
      const done = completeGame(series, game.winner);
      if (!done.ok) return err(done.error.code, withGame(done.error.message, index));
      series = done.value;
    } else if (index < doc.games.length - 1) {
      return err("INVALID_FORMAT", withGame("only the last game may be unfinished", index));
    }
  }
  return ok(series);
}

export type { TeamKey };
