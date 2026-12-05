import { applyAction, availability, completeGame, lockedChampions, type SeriesState, startGame, checkChampion } from "../src";
import { BAN_INDEXES, BLUE_PICK_INDEXES, POOL, RED_PICK_INDEXES, draftAll, expectErr, newSeries, pick, unwrap } from "./helpers";

const G1 = POOL.slice(0, 20);
const G2 = POOL.slice(20, 40);
const aPicksG1 = pick(G1, BLUE_PICK_INDEXES); // team a is blue in game 1
const bPicksG1 = pick(G1, RED_PICK_INDEXES);
const bansG1 = pick(G1, BAN_INDEXES);

/** Game 1 played with team a on blue, then game 2 started with team b on blue (side swap). */
function afterGameOne(mode: "OFF" | "SOFT" | "HARD", format: "BO3" | "BO5" = "BO3"): SeriesState {
  let s = newSeries({ fearless: mode, format });
  s = unwrap(startGame(s, { blueTeam: "a" }));
  s = unwrap(completeGame(draftAll(s, G1), "a"));
  return unwrap(startGame(s, { blueTeam: "b" }));
}

/** Drafts game-2 steps until it is `side`'s turn to pick (index 6 = blue's first pick, index 7 = red's first pick). */
function toFirstPickOf(s: SeriesState, side: "BLUE" | "RED"): SeriesState {
  const upTo = side === "BLUE" ? 6 : 7;
  return draftAll(s, G2.slice(0, upTo));
}

describe("HARD fearless", () => {
  it("locks a team's own earlier picks for that team after a side swap", () => {
    // game 2: team a is RED. Red's first pick is step 8.
    const s = toFirstPickOf(afterGameOne("HARD"), "RED");
    const r = applyAction(s, aPicksG1[0]!);
    expectErr(r, "FEARLESS_LOCKED");
    const av = availability(s, "RED", "PICK").find((x) => x.championId === aPicksG1[0]);
    expect(av).toMatchObject({ available: false, reason: "FEARLESS_LOCKED_BY_TEAM" });
  });

  it("locks the opponent's earlier picks too", () => {
    const s = toFirstPickOf(afterGameOne("HARD"), "RED");
    expectErr(applyAction(s, bPicksG1[0]!), "FEARLESS_LOCKED");
    expect(availability(s, "RED", "PICK").find((x) => x.championId === bPicksG1[0])).toMatchObject({ reason: "FEARLESS_LOCKED_BY_OPPONENT" });
  });

  it("locks for team b (now blue) as well", () => {
    const s = toFirstPickOf(afterGameOne("HARD"), "BLUE");
    expectErr(applyAction(s, bPicksG1[2]!), "FEARLESS_LOCKED");
    expectErr(applyAction(s, aPicksG1[2]!), "FEARLESS_LOCKED");
  });

  it("does not lock champions that were only banned", () => {
    const s = toFirstPickOf(afterGameOne("HARD"), "BLUE");
    expect(checkChampion(s, bansG1[0]!).ok).toBe(true);
    expect(unwrap(applyAction(s, bansG1[0]!))).toBeTruthy();
  });

  it("disallows banning champions nobody can pick any more", () => {
    const s = afterGameOne("HARD");
    expectErr(applyAction(s, aPicksG1[0]!), "FEARLESS_LOCKED");
    expect(availability(s, "BLUE", "BAN").find((x) => x.championId === aPicksG1[0])).toMatchObject({ available: false });
  });

  it("accumulates locks over a BO5", () => {
    let s = afterGameOne("HARD", "BO5");
    s = unwrap(completeGame(draftAll(s, G2), "b"));
    const locked = lockedChampions(s, "a");
    expect(locked.byTeam).toHaveLength(10); // a's picks in games 1 and 2
    expect(locked.byOpponent).toHaveLength(10);
    s = unwrap(startGame(s, { blueTeam: "a" }));
    s = draftAll(s, POOL.slice(40, 46));
    const g2bPicks = pick(G2, BLUE_PICK_INDEXES); // b was blue in game 2
    expectErr(applyAction(s, g2bPicks[0]!), "FEARLESS_LOCKED");
    expectErr(applyAction(s, aPicksG1[4]!), "FEARLESS_LOCKED");
  });

  it("exposes locks per team even with no game in progress", () => {
    let s = newSeries({ fearless: "HARD" });
    s = unwrap(startGame(s, { blueTeam: "a" }));
    s = unwrap(completeGame(draftAll(s, G1), "b"));
    expect(lockedChampions(s, "a").byTeam).toEqual([...aPicksG1].sort());
    expect(lockedChampions(s, "a").byOpponent).toEqual([...bPicksG1].sort());
    const preview = availability(s, "RED", "PICK", "b");
    expect(preview.filter((x) => !x.available)).toHaveLength(10);
  });
});

describe("SOFT fearless", () => {
  it("locks only the team's own earlier picks", () => {
    const s = toFirstPickOf(afterGameOne("SOFT"), "RED"); // team a on red
    expectErr(applyAction(s, aPicksG1[1]!), "FEARLESS_LOCKED");
    expect(unwrap(applyAction(s, bPicksG1[1]!))).toBeTruthy(); // opponent's earlier pick is fine
  });

  it("allows banning a champion still pickable by the opponent", () => {
    const s = afterGameOne("SOFT"); // game 2 step 1: BLUE (team b) bans
    // b picked bPicksG1 in game 1 → locked for b, still pickable by a → ban is meaningful
    expect(unwrap(applyAction(s, bPicksG1[0]!))).toBeTruthy();
  });

  it("reports no opponent locks", () => {
    expect(lockedChampions(afterGameOne("SOFT"), "a").byOpponent).toEqual([]);
  });
});

describe("fearless OFF", () => {
  it("allows re-picking anything in later games", () => {
    const s = toFirstPickOf(afterGameOne("OFF"), "RED");
    expect(unwrap(applyAction(s, aPicksG1[0]!))).toBeTruthy();
    expect(lockedChampions(s, "a")).toEqual({ byTeam: [], byOpponent: [] });
  });
});
