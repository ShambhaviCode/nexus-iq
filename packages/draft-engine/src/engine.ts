import { CHAMPIONS, type Role, ROLES, isKnownChampion, championName } from "./champions";
import {
  type DraftActionType,
  type DraftStep,
  type FearlessMode,
  type SeriesFormat,
  type Side,
  FEARLESS_MODES,
  GAMES_TO_WIN,
  MAX_GAMES,
  SERIES_FORMATS,
  STANDARD_PRO_SEQUENCE,
  validateSequence,
} from "./formats";
import { type Result, err, ok } from "./result";

export type TeamKey = "a" | "b";

export interface TeamInfo {
  readonly name: string;
}

export interface SeriesConfig {
  readonly format: SeriesFormat;
  readonly fearless: FearlessMode;
  readonly sequence: readonly DraftStep[];
  readonly teams: { readonly a: TeamInfo; readonly b: TeamInfo };
}

export interface SeriesConfigInput {
  format: SeriesFormat;
  fearless: FearlessMode;
  /** Defaults to STANDARD_PRO_SEQUENCE. */
  sequence?: readonly DraftStep[];
  teams: { a: TeamInfo; b: TeamInfo };
}

export interface DraftAction {
  /** 1-based position in the sequence. */
  readonly step: number;
  readonly side: Side;
  readonly action: DraftActionType;
  readonly championId: string;
}

export type RoleAssignments = Readonly<Partial<Record<Role, string>>>;

export interface GameState {
  /** 0-based index in the series. */
  readonly index: number;
  readonly blueTeam: TeamKey;
  readonly redTeam: TeamKey;
  readonly actions: readonly DraftAction[];
  readonly roles: Readonly<Record<Side, RoleAssignments>>;
  readonly winner: TeamKey | null;
}

export interface SeriesState {
  readonly config: SeriesConfig;
  readonly games: readonly GameState[];
}

export type UnavailableReason =
  | "PICKED_THIS_GAME"
  | "BANNED_THIS_GAME"
  | "FEARLESS_LOCKED_BY_TEAM"
  | "FEARLESS_LOCKED_BY_OPPONENT"
  | "UNKNOWN_CHAMPION";

export interface ChampionAvailability {
  readonly championId: string;
  readonly available: boolean;
  readonly reason?: UnavailableReason;
}

export interface SeriesScore {
  readonly a: number;
  readonly b: number;
  readonly decided: boolean;
  readonly winner: TeamKey | null;
  readonly gamesToWin: number;
}

const otherTeam = (t: TeamKey): TeamKey => (t === "a" ? "b" : "a");

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

export function createSeries(input: SeriesConfigInput): Result<SeriesState> {
  if (!SERIES_FORMATS.includes(input.format)) return err("INVALID_FORMAT", `Unknown series format "${String(input.format)}"`);
  if (!FEARLESS_MODES.includes(input.fearless)) return err("INVALID_FORMAT", `Unknown fearless mode "${String(input.fearless)}"`);
  const a = input.teams.a.name.trim();
  const b = input.teams.b.name.trim();
  if (!a || !b) return err("INVALID_FORMAT", "Both teams need a name");
  if (a.toLowerCase() === b.toLowerCase()) return err("INVALID_FORMAT", "Team names must differ");
  const sequence = validateSequence(input.sequence ?? STANDARD_PRO_SEQUENCE);
  if (!sequence.ok) return sequence;
  return ok({
    config: Object.freeze({
      format: input.format,
      fearless: input.fearless,
      sequence: sequence.value,
      teams: Object.freeze({ a: Object.freeze({ name: a }), b: Object.freeze({ name: b }) }),
    }),
    games: Object.freeze([]),
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export function seriesScore(series: SeriesState): SeriesScore {
  const gamesToWin = GAMES_TO_WIN[series.config.format];
  let a = 0;
  let b = 0;
  for (const g of series.games) {
    if (g.winner === "a") a++;
    if (g.winner === "b") b++;
  }
  const winner: TeamKey | null = a >= gamesToWin ? "a" : b >= gamesToWin ? "b" : null;
  return { a, b, gamesToWin, winner, decided: winner !== null };
}

/** The game currently being drafted or awaiting a result, if any. */
export function currentGame(series: SeriesState): GameState | null {
  const last = series.games[series.games.length - 1];
  return last && last.winner === null ? last : null;
}

export function isGameComplete(series: SeriesState, game: GameState | null = currentGame(series)): boolean {
  return game !== null && game.actions.length >= series.config.sequence.length;
}

/** Next step of the current game, or null when there is no game in progress or its draft is complete. */
export function currentStep(series: SeriesState): (DraftStep & { readonly step: number }) | null {
  const game = currentGame(series);
  if (!game || isGameComplete(series, game)) return null;
  const s = series.config.sequence[game.actions.length];
  return s ? { ...s, step: game.actions.length + 1 } : null;
}

export function teamOnSide(game: GameState, side: Side): TeamKey {
  return side === "BLUE" ? game.blueTeam : game.redTeam;
}

export function sideOfTeam(game: GameState, team: TeamKey): Side {
  return game.blueTeam === team ? "BLUE" : "RED";
}

/** Champions a team picked in completed games before `beforeGameIndex`. */
function priorPicks(series: SeriesState, team: TeamKey, beforeGameIndex: number): Set<string> {
  const out = new Set<string>();
  for (const g of series.games) {
    if (g.index >= beforeGameIndex) break;
    const side = sideOfTeam(g, team);
    for (const a of g.actions) if (a.action === "PICK" && a.side === side) out.add(a.championId);
  }
  return out;
}

/**
 * Champions `team` cannot pick because of fearless rules, considering games before the current/next one.
 * SOFT: the team's own earlier picks. HARD: both teams' earlier picks.
 */
export function lockedChampions(series: SeriesState, team: TeamKey): { readonly byTeam: string[]; readonly byOpponent: string[] } {
  if (series.config.fearless === "OFF") return { byTeam: [], byOpponent: [] };
  const upTo = currentGame(series)?.index ?? series.games.length;
  const own = priorPicks(series, team, upTo);
  const opp = series.config.fearless === "HARD" ? priorPicks(series, otherTeam(team), upTo) : new Set<string>();
  return { byTeam: [...own].sort(), byOpponent: [...opp].filter((c) => !own.has(c)).sort() };
}

function reasonFor(series: SeriesState, game: GameState, side: Side, action: DraftActionType, championId: string): UnavailableReason | undefined {
  if (!isKnownChampion(championId)) return "UNKNOWN_CHAMPION";
  const used = game.actions.find((a) => a.championId === championId);
  if (used) return used.action === "PICK" ? "PICKED_THIS_GAME" : "BANNED_THIS_GAME";
  if (series.config.fearless === "OFF") return undefined;

  const team = teamOnSide(game, side);
  const ownPrior = priorPicks(series, team, game.index);
  const oppPrior = priorPicks(series, otherTeam(team), game.index);
  const hard = series.config.fearless === "HARD";

  if (action === "PICK") {
    if (ownPrior.has(championId)) return "FEARLESS_LOCKED_BY_TEAM";
    if (hard && oppPrior.has(championId)) return "FEARLESS_LOCKED_BY_OPPONENT";
    return undefined;
  }
  // BAN: banning is only pointless (and disallowed) when nobody could pick the champion anyway.
  const lockedForActing = ownPrior.has(championId) || (hard && oppPrior.has(championId));
  const lockedForOpponent = oppPrior.has(championId) || (hard && ownPrior.has(championId));
  if (lockedForActing && lockedForOpponent) return ownPrior.has(championId) ? "FEARLESS_LOCKED_BY_TEAM" : "FEARLESS_LOCKED_BY_OPPONENT";
  return undefined;
}

/**
 * Availability of every catalog champion for `side` performing `action` in the current game.
 * Without a game in progress, reports availability for a hypothetical next game in which
 * `nextGameBlueTeam` plays blue (fearless locks only).
 */
export function availability(
  series: SeriesState,
  side: Side,
  action: DraftActionType,
  nextGameBlueTeam: TeamKey = "a",
): ChampionAvailability[] {
  const game: GameState = currentGame(series) ?? {
    index: series.games.length,
    blueTeam: nextGameBlueTeam,
    redTeam: otherTeam(nextGameBlueTeam),
    actions: [],
    roles: { BLUE: {}, RED: {} },
    winner: null,
  };
  return CHAMPIONS.map((c) => {
    const reason = reasonFor(series, game, side, action, c.id);
    return reason ? { championId: c.id, available: false, reason } : { championId: c.id, available: true };
  });
}

/** Availability of a single champion for the current step. */
export function checkChampion(series: SeriesState, championId: string): Result<true> {
  const game = currentGame(series);
  if (!game) return err("NO_GAME_IN_PROGRESS", "No game is in progress; start a game first");
  const step = currentStep(series);
  if (!step) return err("DRAFT_COMPLETE", "This game's draft is complete; record the result to continue");
  const reason = reasonFor(series, game, step.side, step.action, championId);
  if (!reason) return ok(true);
  const name = championName(championId);
  switch (reason) {
    case "UNKNOWN_CHAMPION":
      return err("UNKNOWN_CHAMPION", `"${championId}" is not a known champion`, championId);
    case "PICKED_THIS_GAME":
      return err("CHAMPION_ALREADY_PICKED", `${name} has already been picked this game`, championId);
    case "BANNED_THIS_GAME":
      return err("CHAMPION_ALREADY_BANNED", `${name} has already been banned this game`, championId);
    case "FEARLESS_LOCKED_BY_TEAM":
      return err("FEARLESS_LOCKED", `${name} was already played by ${series.config.teams[teamOnSide(game, step.side)].name} this series (fearless)`, championId);
    case "FEARLESS_LOCKED_BY_OPPONENT":
      return err("FEARLESS_LOCKED", `${name} was already played by ${series.config.teams[otherTeam(teamOnSide(game, step.side))].name} this series (hard fearless)`, championId);
  }
}

// ---------------------------------------------------------------------------
// Transitions (all return new state; inputs are never mutated)
// ---------------------------------------------------------------------------

function replaceCurrent(series: SeriesState, game: GameState): SeriesState {
  return { config: series.config, games: Object.freeze([...series.games.slice(0, -1), Object.freeze(game)]) };
}

export function startGame(series: SeriesState, options: { blueTeam: TeamKey }): Result<SeriesState> {
  if (seriesScore(series).decided) return err("SERIES_DECIDED", "The series has already been decided");
  if (currentGame(series)) return err("GAME_ALREADY_IN_PROGRESS", "Finish the current game before starting another");
  if (series.games.length >= MAX_GAMES[series.config.format]) return err("SERIES_DECIDED", "All games of the series have been played");
  if (options.blueTeam !== "a" && options.blueTeam !== "b") return err("INVALID_FORMAT", "blueTeam must be \"a\" or \"b\"");
  const game: GameState = Object.freeze({
    index: series.games.length,
    blueTeam: options.blueTeam,
    redTeam: otherTeam(options.blueTeam),
    actions: Object.freeze([]),
    roles: Object.freeze({ BLUE: Object.freeze({}), RED: Object.freeze({}) }),
    winner: null,
  });
  return ok({ config: series.config, games: Object.freeze([...series.games, game]) });
}

export function applyAction(series: SeriesState, championId: string): Result<SeriesState> {
  const check = checkChampion(series, championId);
  if (!check.ok) return check;
  const game = currentGame(series);
  const step = currentStep(series);
  if (!game || !step) return err("NO_GAME_IN_PROGRESS", "No game is in progress");
  const action: DraftAction = Object.freeze({ step: step.step, side: step.side, action: step.action, championId });
  return ok(replaceCurrent(series, { ...game, actions: Object.freeze([...game.actions, action]) }));
}

/** Reverts the last action of the in-progress game (also clears any role assigned to an undone pick). */
export function undo(series: SeriesState): Result<SeriesState> {
  const game = currentGame(series);
  const last = game?.actions[game.actions.length - 1];
  if (!game || !last) return err("NOTHING_TO_UNDO", "There is no action to undo in the current game");
  const roles = { ...game.roles, [last.side]: withoutChampion(game.roles[last.side], last.championId) };
  return ok(replaceCurrent(series, { ...game, actions: Object.freeze(game.actions.slice(0, -1)), roles: Object.freeze(roles) }));
}

export function completeGame(series: SeriesState, winner: TeamKey): Result<SeriesState> {
  const game = currentGame(series);
  if (!game) return err("NO_GAME_IN_PROGRESS", "No game is in progress");
  if (!isGameComplete(series, game)) {
    return err("DRAFT_NOT_COMPLETE", `Draft has ${series.config.sequence.length - game.actions.length} step(s) remaining`);
  }
  if (winner !== "a" && winner !== "b") return err("INVALID_FORMAT", "winner must be \"a\" or \"b\"");
  return ok(replaceCurrent(series, { ...game, winner }));
}

function withoutChampion(assignments: RoleAssignments, championId: string): RoleAssignments {
  const out: Partial<Record<Role, string>> = {};
  for (const r of ROLES) {
    const c = assignments[r];
    if (c !== undefined && c !== championId) out[r] = c;
  }
  return Object.freeze(out);
}

/**
 * Assigns `role` to a champion picked by `side` in game `gameIndex` (allowed on finished games, for annotation).
 * A champion holds at most one role (reassigning moves it); a role holds at most one champion.
 */
export function assignRole(series: SeriesState, gameIndex: number, side: Side, championId: string, role: Role): Result<SeriesState> {
  const game = series.games[gameIndex];
  if (!game) return err("INVALID_ROLE_ASSIGNMENT", `Game ${gameIndex + 1} does not exist`);
  if (!ROLES.includes(role)) return err("INVALID_ROLE_ASSIGNMENT", `Unknown role "${String(role)}"`);
  const picked = game.actions.some((a) => a.action === "PICK" && a.side === side && a.championId === championId);
  if (!picked) return err("INVALID_ROLE_ASSIGNMENT", `${championName(championId)} was not picked by ${side} in game ${gameIndex + 1}`, championId);
  const holder = game.roles[side][role];
  if (holder !== undefined && holder !== championId) {
    return err("INVALID_ROLE_ASSIGNMENT", `${role} is already assigned to ${championName(holder)} on ${side}`, championId);
  }
  const next = { ...withoutChampion(game.roles[side], championId), [role]: championId };
  const updated: GameState = Object.freeze({ ...game, roles: Object.freeze({ ...game.roles, [side]: Object.freeze(next) }) });
  return ok({ config: series.config, games: Object.freeze(series.games.map((g) => (g.index === gameIndex ? updated : g))) });
}

export function clearRole(series: SeriesState, gameIndex: number, side: Side, role: Role): Result<SeriesState> {
  const game = series.games[gameIndex];
  if (!game) return err("INVALID_ROLE_ASSIGNMENT", `Game ${gameIndex + 1} does not exist`);
  const next: Partial<Record<Role, string>> = { ...game.roles[side] };
  delete next[role];
  const updated: GameState = Object.freeze({ ...game, roles: Object.freeze({ ...game.roles, [side]: Object.freeze(next) }) });
  return ok({ config: series.config, games: Object.freeze(series.games.map((g) => (g.index === gameIndex ? updated : g))) });
}

/** Picks and bans of one side in a game, in draft order. */
export function sideSummary(game: GameState, side: Side): { readonly picks: string[]; readonly bans: string[] } {
  return {
    picks: game.actions.filter((a) => a.side === side && a.action === "PICK").map((a) => a.championId),
    bans: game.actions.filter((a) => a.side === side && a.action === "BAN").map((a) => a.championId),
  };
}

export { otherTeam };
