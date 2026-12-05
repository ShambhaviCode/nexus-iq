import {
  CHAMPIONS,
  DRAFT_SERIES_SCHEMA_VERSION,
  applyAction,
  assignRole,
  championIdFromName,
  championName,
  compareDrafts,
  completeGame,
  getChampion,
  parseSeries,
  serializeSeries,
  snapshotGame,
  startGame,
} from "../src";
import { BLUE_PICK_INDEXES, POOL, draftAll, expectErr, newSeries, pick, unwrap } from "./helpers";

const G1 = POOL.slice(0, 20);

function playedSeries() {
  let s = newSeries({ fearless: "HARD" });
  s = unwrap(startGame(s, { blueTeam: "a" }));
  s = draftAll(s, G1);
  s = unwrap(assignRole(s, 0, "BLUE", G1[6]!, "JUNGLE"));
  s = unwrap(completeGame(s, "a"));
  s = unwrap(startGame(s, { blueTeam: "b" }));
  return draftAll(s, POOL.slice(20, 27));
}

describe("serialization", () => {
  it("round-trips a series with finished and in-progress games", () => {
    const s = playedSeries();
    const doc = serializeSeries(s);
    expect(doc.schemaVersion).toBe(DRAFT_SERIES_SCHEMA_VERSION);
    expect(doc.games[0]!.roles.BLUE).toEqual({ JUNGLE: G1[6] });
    const parsed = unwrap(parseSeries(JSON.stringify(doc)));
    expect(serializeSeries(parsed)).toEqual(doc);
  });

  it("rejects a document with an illegal action (fearless violation)", () => {
    const doc = serializeSeries(playedSeries());
    const aPick = pick(G1, BLUE_PICK_INDEXES)[0]!;
    doc.games[1]!.actions[6] = aPick; // blue pick in game 2 re-uses a game-1 pick
    const r = parseSeries(doc);
    expectErr(r, "FEARLESS_LOCKED");
    if (!r.ok) expect(r.error.message).toMatch(/^Game 2:/);
  });

  it("rejects duplicate champions, unknown champions and bad structure", () => {
    const doc = serializeSeries(playedSeries());
    const dup = structuredClone(doc);
    dup.games[0]!.actions[3] = dup.games[0]!.actions[2]!;
    expectErr(parseSeries(dup), "CHAMPION_ALREADY_BANNED");
    const unknown = structuredClone(doc);
    unknown.games[0]!.actions[0] = "definitely-not-real";
    expectErr(parseSeries(unknown), "UNKNOWN_CHAMPION");
    expectErr(parseSeries({ ...doc, schemaVersion: "v0" }), "INVALID_FORMAT");
    expectErr(parseSeries("{not json"), "INVALID_FORMAT");
  });

  it("rejects an unfinished game that is not the last one and winners of incomplete drafts", () => {
    const doc = serializeSeries(playedSeries());
    const early = structuredClone(doc);
    early.games[0]!.winner = null;
    expectErr(parseSeries(early), "INVALID_FORMAT");
    const premature = structuredClone(doc);
    premature.games[1]!.winner = "a";
    expectErr(parseSeries(premature), "DRAFT_NOT_COMPLETE");
  });

  it("rejects a role assigned to a champion the side did not pick", () => {
    const doc = serializeSeries(playedSeries());
    doc.games[0]!.roles.RED = { TOP: G1[0]! };
    expectErr(parseSeries(doc), "INVALID_ROLE_ASSIGNMENT");
  });
});

describe("compareDrafts", () => {
  function scenario(champs: string[]) {
    return draftAll(unwrap(startGame(newSeries({ fearless: "OFF", format: "BO1" }), { blueTeam: "a" })), champs);
  }

  it("diffs two drafts deterministically", () => {
    const a = scenario(G1);
    const variant = [...G1];
    variant[6] = POOL[100]!; // different blue first pick
    variant[0] = POOL[101]!; // different first ban
    const b = scenario(variant);
    const cmp = compareDrafts(snapshotGame(a, "Plan A")!, snapshotGame(b, "Plan B")!);
    expect(cmp.identicalSteps).toBe(18);
    expect(cmp.picksOnlyInA).toEqual([G1[6]]);
    expect(cmp.picksOnlyInB).toEqual([POOL[100]]);
    expect(cmp.bansOnlyInB).toEqual([POOL[101]]);
    expect(cmp.bySide.BLUE.picksOnlyInA).toEqual([G1[6]]);
    expect(cmp.bySide.RED.picksOnlyInA).toEqual([]);
    expect(cmp.sharedPicks).toHaveLength(9);
    expect(cmp.steps[6]).toMatchObject({ step: 7, side: "BLUE", action: "PICK", a: G1[6], b: POOL[100], same: false });
    expect(cmp.diffSummary[0]).toBe("18 of 20 steps identical");
    expect(compareDrafts(snapshotGame(a, "A")!, snapshotGame(b, "B")!)).toEqual(compareDrafts(snapshotGame(a, "A")!, snapshotGame(b, "B")!));
  });

  it("handles partial drafts and identical drafts", () => {
    const full = scenario(G1);
    const partial = scenario(G1.slice(0, 5));
    const cmp = compareDrafts(snapshotGame(full, "Full")!, snapshotGame(partial, "Partial")!);
    expect(cmp.steps[10]).toMatchObject({ a: G1[10], b: null, same: false });
    expect(cmp.identicalSteps).toBe(5);
    const same = compareDrafts(snapshotGame(full, "X")!, snapshotGame(full, "Y")!);
    expect(same.diffSummary).toContain("Drafts are identical");
  });

  it("reports role coverage per side", () => {
    let a = scenario(G1);
    a = unwrap(assignRole(a, 0, "RED", G1[7]!, "TOP"));
    const cmp = compareDrafts(snapshotGame(a, "A")!, snapshotGame(scenario(G1), "B")!);
    expect(cmp.bySide.RED.rolesA).toEqual(["TOP"]);
    expect(cmp.bySide.RED.rolesB).toEqual([]);
  });

  it("returns null snapshot for a series without games", () => {
    expect(snapshotGame(newSeries(), "x")).toBeNull();
  });
});

describe("champion catalog", () => {
  it("has a full roster with unique ids and valid roles", () => {
    expect(CHAMPIONS.length).toBeGreaterThanOrEqual(165);
    expect(new Set(CHAMPIONS.map((c) => c.id)).size).toBe(CHAMPIONS.length);
    for (const c of CHAMPIONS) expect(c.roles.length).toBeGreaterThan(0);
  });

  it("normalises provider spellings to ids", () => {
    expect(championIdFromName("Kai'Sa")).toBe("kaisa");
    expect(championIdFromName("Nunu & Willump")).toBe("nunu");
    expect(championIdFromName("MonkeyKing")).toBe("wukong");
    expect(championIdFromName("Dr. Mundo")).toBe("drmundo");
    expect(championIdFromName("Not A Champion")).toBeUndefined();
    expect(championName("ksante")).toBe("K'Sante");
    expect(getChampion("leesin")?.roles).toContain("JUNGLE");
  });

  it("applyAction accepts ids, not display names", () => {
    const s = unwrap(startGame(newSeries(), { blueTeam: "a" }));
    expectErr(applyAction(s, "Kai'Sa"), "UNKNOWN_CHAMPION");
  });
});
