import { applyAction, createSeries, currentGame, startGame, type SeriesState } from "@nexus/draft-engine";
import { matchesSearch, roleOf, slotsFor, toChampionIds } from "./draft-helpers";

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
