import { z } from "zod";
import { type Result, err, ok } from "./result";

export const SIDES = ["BLUE", "RED"] as const;
export type Side = (typeof SIDES)[number];
export const DRAFT_ACTION_TYPES = ["BAN", "PICK"] as const;
export type DraftActionType = (typeof DRAFT_ACTION_TYPES)[number];

export interface DraftStep {
  readonly side: Side;
  readonly action: DraftActionType;
}

export const SERIES_FORMATS = ["BO1", "BO3", "BO5"] as const;
export type SeriesFormat = (typeof SERIES_FORMATS)[number];

export const GAMES_TO_WIN: Readonly<Record<SeriesFormat, number>> = { BO1: 1, BO3: 2, BO5: 3 };
export const MAX_GAMES: Readonly<Record<SeriesFormat, number>> = { BO1: 1, BO3: 3, BO5: 5 };

/**
 * OFF  – no cross-game restrictions.
 * SOFT – a champion a team picked earlier in the series is unavailable to that same team.
 * HARD – a champion picked by either team earlier in the series is unavailable to both teams
 *        (the rule used in current professional play). Bans never lock champions.
 */
export const FEARLESS_MODES = ["OFF", "SOFT", "HARD"] as const;
export type FearlessMode = (typeof FEARLESS_MODES)[number];

const step = (s: "B" | "R", action: DraftActionType): DraftStep => ({ side: s === "B" ? "BLUE" : "RED", action });

/** Professional tournament draft: 3 bans each, 3 picks each (B R R B B R), 2 bans each (R B R B), 2 picks each (R B B R). */
export const STANDARD_PRO_SEQUENCE: readonly DraftStep[] = Object.freeze([
  step("B", "BAN"), step("R", "BAN"), step("B", "BAN"), step("R", "BAN"), step("B", "BAN"), step("R", "BAN"),
  step("B", "PICK"), step("R", "PICK"), step("R", "PICK"), step("B", "PICK"), step("B", "PICK"), step("R", "PICK"),
  step("R", "BAN"), step("B", "BAN"), step("R", "BAN"), step("B", "BAN"),
  step("R", "PICK"), step("B", "PICK"), step("B", "PICK"), step("R", "PICK"),
]);

/** Ranked-style draft: 5 simultaneous-style bans per side (serialised B,R alternating), then picks B R R B B R R B B R. */
export const SOLO_QUEUE_STYLE_SEQUENCE: readonly DraftStep[] = Object.freeze([
  step("B", "BAN"), step("R", "BAN"), step("B", "BAN"), step("R", "BAN"), step("B", "BAN"),
  step("R", "BAN"), step("B", "BAN"), step("R", "BAN"), step("B", "BAN"), step("R", "BAN"),
  step("B", "PICK"), step("R", "PICK"), step("R", "PICK"), step("B", "PICK"), step("B", "PICK"),
  step("R", "PICK"), step("R", "PICK"), step("B", "PICK"), step("B", "PICK"), step("R", "PICK"),
]);

export const PRESET_SEQUENCES = {
  STANDARD_PRO: STANDARD_PRO_SEQUENCE,
  SOLO_QUEUE_STYLE: SOLO_QUEUE_STYLE_SEQUENCE,
} as const;
export type PresetSequenceName = keyof typeof PRESET_SEQUENCES;

export const draftStepSchema = z.object({ side: z.enum(SIDES), action: z.enum(DRAFT_ACTION_TYPES) });

export const draftSequenceSchema = z
  .array(draftStepSchema)
  .min(1, "sequence must contain at least one step")
  .max(30, "sequence may contain at most 30 steps")
  .superRefine((steps, ctx) => {
    for (const side of SIDES) {
      const picks = steps.filter((s) => s.side === side && s.action === "PICK").length;
      if (picks < 1) ctx.addIssue({ code: "custom", message: `${side} must have at least one pick` });
      if (picks > 5) ctx.addIssue({ code: "custom", message: `${side} may have at most 5 picks (has ${picks})` });
    }
  });

export function validateSequence(input: unknown): Result<readonly DraftStep[]> {
  const parsed = draftSequenceSchema.safeParse(input);
  if (!parsed.success) {
    return err("INVALID_FORMAT", `Invalid draft sequence: ${parsed.error.issues.map((i) => i.message).join("; ")}`);
  }
  return ok(Object.freeze(parsed.data.map((s) => Object.freeze({ side: s.side, action: s.action }))));
}

export function otherSide(side: Side): Side {
  return side === "BLUE" ? "RED" : "BLUE";
}
