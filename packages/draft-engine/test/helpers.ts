import { CHAMPIONS, type Result, type SeriesState, type DraftErrorCode, applyAction, createSeries, startGame, type SeriesConfigInput } from "../src";

export const POOL: string[] = CHAMPIONS.map((c) => c.id);

export function unwrap<T>(r: Result<T>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value;
}

export function expectErr(r: Result<unknown>, code: DraftErrorCode): void {
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.error.code).toBe(code);
    expect(r.error.message.length).toBeGreaterThan(0);
  }
}

export function newSeries(overrides: Partial<SeriesConfigInput> = {}): SeriesState {
  return unwrap(createSeries({ format: "BO3", fearless: "HARD", teams: { a: { name: "Aurora" }, b: { name: "Basilisk" } }, ...overrides }));
}

export function draftAll(series: SeriesState, champions: readonly string[]): SeriesState {
  let s = series;
  for (const c of champions) s = unwrap(applyAction(s, c));
  return s;
}

/** Standard sequence index → role of that step: blue picks at 7,10,11,18,19 (1-based), red at 8,9,12,17,20. */
export const BLUE_PICK_INDEXES = [6, 9, 10, 17, 18];
export const RED_PICK_INDEXES = [7, 8, 11, 16, 19];
export const BAN_INDEXES = [0, 1, 2, 3, 4, 5, 12, 13, 14, 15];

export function pick(list: readonly string[], idx: number[]): string[] {
  return idx.map((i) => {
    const v = list[i];
    if (v === undefined) throw new Error(`no champion at ${i}`);
    return v;
  });
}

export function startedGame(series: SeriesState, blueTeam: "a" | "b" = "a"): SeriesState {
  return unwrap(startGame(series, { blueTeam }));
}
