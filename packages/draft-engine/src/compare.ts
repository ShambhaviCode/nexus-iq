import { ROLES, type Role, championName } from "./champions";
import { type DraftActionType, type DraftStep, type Side, SIDES } from "./formats";
import { type GameState, type RoleAssignments, type SeriesState, currentGame } from "./engine";

/** A single game's draft, detached from its series (e.g. the current game of a saved scenario). */
export interface DraftSnapshot {
  readonly label: string;
  readonly sequence: readonly DraftStep[];
  readonly actions: readonly { readonly step: number; readonly side: Side; readonly action: DraftActionType; readonly championId: string }[];
  readonly roles: Readonly<Record<Side, RoleAssignments>>;
  readonly blueTeamName: string;
  readonly redTeamName: string;
}

/** Snapshot of game `gameIndex`, or of the current/most recent game when omitted. Null if the series has no games. */
export function snapshotGame(series: SeriesState, label: string, gameIndex?: number): DraftSnapshot | null {
  const game: GameState | undefined =
    gameIndex === undefined ? (currentGame(series) ?? series.games[series.games.length - 1]) : series.games[gameIndex];
  if (!game) return null;
  return {
    label,
    sequence: series.config.sequence,
    actions: game.actions,
    roles: game.roles,
    blueTeamName: series.config.teams[game.blueTeam].name,
    redTeamName: series.config.teams[game.redTeam].name,
  };
}

export interface StepComparison {
  readonly step: number;
  readonly side: Side | null;
  readonly action: DraftActionType | null;
  readonly a: string | null;
  readonly b: string | null;
  readonly same: boolean;
}

export interface SideComparison {
  readonly sharedPicks: string[];
  readonly picksOnlyInA: string[];
  readonly picksOnlyInB: string[];
  readonly sharedBans: string[];
  readonly bansOnlyInA: string[];
  readonly bansOnlyInB: string[];
  readonly rolesA: Role[];
  readonly rolesB: Role[];
}

export interface DraftComparison {
  readonly labels: { readonly a: string; readonly b: string };
  readonly sharedPicks: string[];
  readonly picksOnlyInA: string[];
  readonly picksOnlyInB: string[];
  readonly sharedBans: string[];
  readonly bansOnlyInA: string[];
  readonly bansOnlyInB: string[];
  readonly bySide: Readonly<Record<Side, SideComparison>>;
  readonly steps: StepComparison[];
  readonly identicalSteps: number;
  readonly diffSummary: string[];
}

const sorted = (xs: Iterable<string>): string[] => [...xs].sort();
const collect = (d: DraftSnapshot, action: DraftActionType, side?: Side): Set<string> =>
  new Set(d.actions.filter((x) => x.action === action && (side === undefined || x.side === side)).map((x) => x.championId));
const intersect = (a: Set<string>, b: Set<string>) => sorted([...a].filter((x) => b.has(x)));
const minus = (a: Set<string>, b: Set<string>) => sorted([...a].filter((x) => !b.has(x)));
const assignedRoles = (r: RoleAssignments): Role[] => ROLES.filter((role) => r[role] !== undefined);
const names = (ids: string[]) => ids.map(championName).join(", ");

/** Deterministic comparison of two drafts. Champion lists are sorted by id. */
export function compareDrafts(a: DraftSnapshot, b: DraftSnapshot): DraftComparison {
  const pa = collect(a, "PICK");
  const pb = collect(b, "PICK");
  const ba = collect(a, "BAN");
  const bb = collect(b, "BAN");

  const compareSide = (side: Side): SideComparison => {
    const spa = collect(a, "PICK", side);
    const spb = collect(b, "PICK", side);
    const sba = collect(a, "BAN", side);
    const sbb = collect(b, "BAN", side);
    return {
      sharedPicks: intersect(spa, spb),
      picksOnlyInA: minus(spa, spb),
      picksOnlyInB: minus(spb, spa),
      sharedBans: intersect(sba, sbb),
      bansOnlyInA: minus(sba, sbb),
      bansOnlyInB: minus(sbb, sba),
      rolesA: assignedRoles(a.roles[side]),
      rolesB: assignedRoles(b.roles[side]),
    };
  };
  const bySide: Record<Side, SideComparison> = { BLUE: compareSide("BLUE"), RED: compareSide("RED") };

  const length = Math.max(a.sequence.length, b.sequence.length);
  const steps: StepComparison[] = [];
  for (let i = 0; i < length; i++) {
    const stepDef = a.sequence[i] ?? b.sequence[i];
    const ca = a.actions[i]?.championId ?? null;
    const cb = b.actions[i]?.championId ?? null;
    steps.push({ step: i + 1, side: stepDef?.side ?? null, action: stepDef?.action ?? null, a: ca, b: cb, same: ca !== null && ca === cb });
  }

  const result = {
    labels: { a: a.label, b: b.label },
    sharedPicks: intersect(pa, pb),
    picksOnlyInA: minus(pa, pb),
    picksOnlyInB: minus(pb, pa),
    sharedBans: intersect(ba, bb),
    bansOnlyInA: minus(ba, bb),
    bansOnlyInB: minus(bb, ba),
    bySide,
    steps,
    identicalSteps: steps.filter((s) => s.same).length,
  };

  const summary: string[] = [];
  summary.push(`${result.identicalSteps} of ${length} steps identical`);
  if (length > 0 && result.identicalSteps === length) {
    summary.push("Drafts are identical");
    return { ...result, diffSummary: summary };
  }
  if (result.sharedPicks.length) summary.push(`Both drafts pick ${names(result.sharedPicks)}`);
  for (const side of SIDES) {
    const s = bySide[side];
    if (s.picksOnlyInA.length) summary.push(`${a.label} ${side} picks ${names(s.picksOnlyInA)} instead`);
    if (s.picksOnlyInB.length) summary.push(`${b.label} ${side} picks ${names(s.picksOnlyInB)} instead`);
  }
  if (result.bansOnlyInA.length) summary.push(`Only ${a.label} bans ${names(result.bansOnlyInA)}`);
  if (result.bansOnlyInB.length) summary.push(`Only ${b.label} bans ${names(result.bansOnlyInB)}`);

  return { ...result, diffSummary: summary };
}
