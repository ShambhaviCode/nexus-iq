import {
  type DraftActionType,
  type GameState,
  type Role,
  type SeriesState,
  type Side,
  type TeamKey,
  type UnavailableReason,
  championIdFromName,
  currentGame,
  lockedChampions,
} from "@nexus/draft-engine";
import type { TeamScoutingReport } from "@nexus/shared";

export interface DraftSlot {
  /** 1-based step in the sequence. */
  step: number;
  side: Side;
  action: DraftActionType;
  championId: string | null;
  /** True when this is the step the draft is waiting for. */
  active: boolean;
}

/** Ban and pick slots for one side of a game, in sequence order, derived only from the engine state. */
export function slotsFor(series: SeriesState, game: GameState | null, side: Side, isCurrent: boolean): { bans: DraftSlot[]; picks: DraftSlot[] } {
  const actions = game?.actions ?? [];
  const nextIndex = actions.length;
  const bans: DraftSlot[] = [];
  const picks: DraftSlot[] = [];
  series.config.sequence.forEach((s, i) => {
    if (s.side !== side) return;
    const slot: DraftSlot = {
      step: i + 1,
      side: s.side,
      action: s.action,
      championId: actions[i]?.championId ?? null,
      active: isCurrent && game !== null && i === nextIndex,
    };
    (s.action === "BAN" ? bans : picks).push(slot);
  });
  return { bans, picks };
}

export const REASON_LABEL: Record<UnavailableReason, string> = {
  PICKED_THIS_GAME: "Already picked this game",
  BANNED_THIS_GAME: "Banned this game",
  FEARLESS_LOCKED_BY_TEAM: "Fearless: this team already played it in the series",
  FEARLESS_LOCKED_BY_OPPONENT: "Fearless: the opponent already played it in the series",
  UNKNOWN_CHAMPION: "Unknown champion",
};

export function isFearlessReason(reason: UnavailableReason | undefined): boolean {
  return reason === "FEARLESS_LOCKED_BY_TEAM" || reason === "FEARLESS_LOCKED_BY_OPPONENT";
}

/** Role currently assigned to a champion on a side, if any. */
export function roleOf(game: GameState, side: Side, championId: string): Role | undefined {
  const entries = Object.entries(game.roles[side]);
  const hit = entries.find(([, id]) => id === championId);
  const role = hit?.[0];
  return role === "TOP" || role === "JUNGLE" || role === "MID" || role === "BOTTOM" || role === "SUPPORT" ? role : undefined;
}

export function teamName(series: SeriesState, team: TeamKey): string {
  return series.config.teams[team].name;
}

/** Maps provider display names (from scouting) to engine champion ids, dropping names the catalog does not know. */
export function toChampionIds(names: readonly string[]): string[] {
  const ids: string[] = [];
  for (const n of names) {
    const id = championIdFromName(n);
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function scoutingBanPool(champions: TeamScoutingReport["champions"]) {
  return champions.map((c) => ({ champion: championIdFromName(c.champion) ?? c.champion, games: c.picks, wins: c.wins }));
}

export function draftUnavailable(series: SeriesState | null, team: TeamKey | null): string[] {
  if (!series) return [];
  const used = currentGame(series)?.actions.map((action) => action.championId) ?? [];
  if (!team) return used;
  const locks = lockedChampions(series, team);
  return [...new Set([...used, ...locks.byTeam, ...locks.byOpponent])];
}

export function matchesSearch(name: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return name.toLowerCase().includes(q) || name.toLowerCase().replace(/[^a-z0-9]/g, "").includes(q.replace(/[^a-z0-9]/g, ""));
}
