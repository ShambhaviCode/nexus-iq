import { teamMacroReportSchema, teamScoutingReportSchema } from "@nexus/shared";
import { z } from "zod";

/**
 * Report sections carry `data: unknown` in the contract. Each renderer validates its payload here so a
 * malformed or older report renders an explicit "unavailable" note instead of wrong numbers.
 */
export const macroSectionDataSchema = teamMacroReportSchema.pick({ goldDiffCurve: true, objectiveTimings: true });
export const playersSectionDataSchema = teamScoutingReportSchema.shape.players;
export const draftSectionDataSchema = teamScoutingReportSchema.shape.draft.extend({ champions: teamScoutingReportSchema.shape.champions });
export const matchesSectionDataSchema = teamScoutingReportSchema.shape.recentMatches;

export type MacroSectionData = z.infer<typeof macroSectionDataSchema>;
export type PlayersSectionData = z.infer<typeof playersSectionDataSchema>;
export type DraftSectionData = z.infer<typeof draftSectionDataSchema>;
export type MatchesSectionData = z.infer<typeof matchesSectionDataSchema>;

export function parseSectionData<T>(schema: z.ZodType<T>, data: unknown): T | null {
  const parsed = schema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/** Series for the gold-difference chart: stacked lower bound + band width, with gaps where the CI is unknown. */
export function goldCurveSeries(curve: MacroSectionData["goldDiffCurve"]) {
  const minutes = curve.map((p) => p.minute);
  const mean = curve.map((p) => Math.round(p.mean));
  const lower = curve.map((p) => (p.lower === null || p.upper === null ? "-" : Math.round(p.lower)));
  const band = curve.map((p) => (p.lower === null || p.upper === null ? "-" : Math.round(p.upper - p.lower)));
  return { minutes, mean, lower, band };
}

export function windowLabel(w: { games: number; from?: string | null; to?: string | null; patches: string[] }): string {
  const parts = [`${w.games} game${w.games === 1 ? "" : "s"}`];
  if (w.patches.length) parts.push(`patch${w.patches.length > 1 ? "es" : ""} ${w.patches.join(", ")}`);
  return parts.join(" · ");
}
