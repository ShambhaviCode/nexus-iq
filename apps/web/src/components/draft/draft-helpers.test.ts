import { CHAMPIONS, applyAction, completeGame, createSeries, currentGame, startGame, suggestBans, type SeriesState } from "@nexus/draft-engine";
import { draftUnavailable, matchesSearch, roleOf, scoutingBanPool, slotsFor, toChampionIds } from "./draft-helpers";

function started(): SeriesState {
  const s = createSeries({ format: "BO3", fearless: "HARD", teams: { a: { name: "Us" }, b: { name: "Them" } } });
  if (!s.ok) throw new Error(s.error.message);
  const g = startGame(s.value, { blueTeam: "a" });
  if (!g.ok) throw new Error(g.error.message);
  return g.value;
}

describe("slotsFor", () => {
  it("splits the standard sequence into 5 bans and 5 picks per side and marks the active step", () => {
    let s = started();
    const r = applyAction(s, "azir");
    if (!r.ok) throw new Error(r.error.message);
    s = r.value;
    const blue = slotsFor(s, currentGame(s), "BLUE", true);
    const red = slotsFor(s, currentGame(s), "RED", true);
    expect(blue.bans).toHaveLength(5);
    expect(blue.picks).toHaveLength(5);
    expect(blue.bans[0]).toMatchObject({ step: 1, championId: "azir", active: false });
    expect(red.bans[0]).toMatchObject({ step: 2, championId: null, active: true });
    expect(blue.picks.every((p) => !p.active)).toBe(true);
  });

  it("marks nothing active for a non-current game", () => {
    const s = started();
    const blue = slotsFor(s, currentGame(s), "BLUE", false);
    expect([...blue.bans, ...blue.picks].some((x) => x.active)).toBe(false);
  });
});

describe("helpers", () => {
  it("maps provider display names to engine ids and drops unknown names", () => {
    expect(toChampionIds(["Kai'Sa", "Nunu & Willump", "Not A Champion", "Kai'Sa"])).toEqual(["kaisa", "nunu"]);
  });

  it("matches search ignoring case and punctuation", () => {
    expect(matchesSearch("Kai'Sa", "kais")).toBe(true);
    expect(matchesSearch("Aurelion Sol", "aurelionsol")).toBe(true);
    expect(matchesSearch("Ahri", "zed")).toBe(false);
    expect(matchesSearch("Ahri", "  ")).toBe(true);
  });

  it("finds the role assigned to a champion", () => {
    const s = started();
    const game = currentGame(s);
    if (!game) throw new Error("no game");
    expect(roleOf({ ...game, roles: { BLUE: { MID: "azir" }, RED: {} } }, "BLUE", "azir")).toBe("MID");
    expect(roleOf(game, "BLUE", "azir")).toBeUndefined();
  });
});

describe("ban suggestion inputs", () => {
  it("normalizes provider names before excluding draft champion ids", () => {
    const stats = { bansBy: 0, bansAgainst: 0, roles: [] };
    const opponentPool = scoutingBanPool([
      { champion: "Kai'Sa", picks: 7, wins: 5, ...stats },
      { champion: "Ahri", picks: 4, wins: 3, ...stats },
      { champion: "Unknown", picks: 3, wins: 1, ...stats },
    ]);
    expect(suggestBans({ opponentPool, unavailable: ["kaisa"] }).map((c) => c.champion)).toEqual(["ahri", "Unknown"]);
  });

  it("uses current actions and only the scouted team's Fearless locks", () => {
    let series = started();
    const pool = CHAMPIONS.slice(0, 20).map((champion) => champion.id);
    for (const id of pool) {
      const result = applyAction(series, id);
      if (!result.ok) throw new Error(result.error.message);
      series = result.value;
    }
    const finished = completeGame(series, "a");
    if (!finished.ok) throw new Error(finished.error.message);
    const next = startGame(finished.value, { blueTeam: "b" });
    if (!next.ok) throw new Error(next.error.message);
    series = next.value;
    const used = CHAMPIONS.slice(20, 27).map((champion) => champion.id);
    for (const id of used) {
      const action = applyAction(series, id);
      if (!action.ok) throw new Error(action.error.message);
      series = action.value;
    }

    const previousActions = series.games[0]!.actions;
    const ownPicks = previousActions.filter((a) => a.action === "PICK" && a.side === "RED").map((a) => a.championId);
    const opposingPicks = previousActions.filter((a) => a.action === "PICK" && a.side === "BLUE").map((a) => a.championId);
    expect(draftUnavailable(series, "b")).toEqual(expect.arrayContaining([...used, ...ownPicks, ...opposingPicks]));
    const soft = { ...series, config: { ...series.config, fearless: "SOFT" as const } };
    expect(draftUnavailable(soft, "b")).toEqual(expect.arrayContaining([...used, ...ownPicks]));
    for (const id of opposingPicks) expect(draftUnavailable(soft, "b")).not.toContain(id);
    const off = { ...series, config: { ...series.config, fearless: "OFF" as const } };
    expect(draftUnavailable(off, "b")).toEqual(used);
    expect(draftUnavailable(series, null)).toEqual(used);
    expect(draftUnavailable(null, "b")).toEqual([]);
    expect(draftUnavailable(finished.value, "b")).toEqual(expect.arrayContaining([...ownPicks, ...opposingPicks]));
  });
});
