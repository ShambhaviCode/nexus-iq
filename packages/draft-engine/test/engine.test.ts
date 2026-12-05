import {
  STANDARD_PRO_SEQUENCE,
  applyAction,
  assignRole,
  availability,
  checkChampion,
  clearRole,
  completeGame,
  createSeries,
  currentGame,
  currentStep,
  isGameComplete,
  seriesScore,
  sideSummary,
  startGame,
  undo,
} from "../src";
import { BLUE_PICK_INDEXES, POOL, RED_PICK_INDEXES, draftAll, expectErr, newSeries, pick, startedGame, unwrap } from "./helpers";

const G1 = POOL.slice(0, 20);

describe("series construction", () => {
  it("defaults to the 20-step professional sequence", () => {
    const s = newSeries();
    expect(s.config.sequence).toHaveLength(20);
    expect(s.config.sequence).toEqual(STANDARD_PRO_SEQUENCE);
    expect(s.games).toHaveLength(0);
  });

  it("standard sequence has the correct phase layout", () => {
    const code = STANDARD_PRO_SEQUENCE.map((x) => `${x.side[0]}${x.action[0]}`).join(" ");
    expect(code).toBe("BB RB BB RB BB RB BP RP RP BP BP RP RB BB RB BB RP BP BP RP");
  });

  it("rejects identical or empty team names", () => {
    expectErr(createSeries({ format: "BO3", fearless: "OFF", teams: { a: { name: "X" }, b: { name: "x" } } }), "INVALID_FORMAT");
    expectErr(createSeries({ format: "BO3", fearless: "OFF", teams: { a: { name: " " }, b: { name: "Y" } } }), "INVALID_FORMAT");
  });

  it("rejects invalid custom sequences", () => {
    const teams = { a: { name: "A" }, b: { name: "B" } };
    expectErr(createSeries({ format: "BO1", fearless: "OFF", teams, sequence: [] }), "INVALID_FORMAT");
    expectErr(createSeries({ format: "BO1", fearless: "OFF", teams, sequence: [{ side: "BLUE", action: "PICK" }] }), "INVALID_FORMAT");
    const sixPicks = Array.from({ length: 6 }, () => ({ side: "BLUE" as const, action: "PICK" as const }));
    expectErr(createSeries({ format: "BO1", fearless: "OFF", teams, sequence: [...sixPicks, { side: "RED", action: "PICK" }] }), "INVALID_FORMAT");
    const tooLong = Array.from({ length: 31 }, (_, i) => ({ side: i % 2 ? ("RED" as const) : ("BLUE" as const), action: "BAN" as const }));
    expectErr(createSeries({ format: "BO1", fearless: "OFF", teams, sequence: tooLong }), "INVALID_FORMAT");
  });

  it("accepts a valid custom sequence and drafts by it", () => {
    let s = unwrap(
      createSeries({
        format: "BO1",
        fearless: "OFF",
        teams: { a: { name: "A" }, b: { name: "B" } },
        sequence: [
          { side: "RED", action: "BAN" },
          { side: "BLUE", action: "PICK" },
          { side: "RED", action: "PICK" },
        ],
      }),
    );
    s = startedGame(s);
    expect(currentStep(s)).toEqual({ side: "RED", action: "BAN", step: 1 });
    s = draftAll(s, ["ahri", "azir", "orianna"]);
    expect(isGameComplete(s)).toBe(true);
  });
});

describe("a legal standard draft", () => {
  it("walks all 20 steps with correct side/action attribution", () => {
    let s = startedGame(newSeries());
    for (let i = 0; i < 20; i++) {
      const step = currentStep(s);
      expect(step).toEqual({ ...STANDARD_PRO_SEQUENCE[i], step: i + 1 });
      s = unwrap(applyAction(s, G1[i]!));
    }
    expect(currentStep(s)).toBeNull();
    expect(isGameComplete(s)).toBe(true);
    const game = currentGame(s)!;
    expect(sideSummary(game, "BLUE").picks).toEqual(pick(G1, BLUE_PICK_INDEXES));
    expect(sideSummary(game, "RED").picks).toEqual(pick(G1, RED_PICK_INDEXES));
    expect(sideSummary(game, "BLUE").bans).toHaveLength(5);
  });

  it("never mutates the previous state", () => {
    const s0 = startedGame(newSeries());
    const s1 = unwrap(applyAction(s0, "ahri"));
    expect(currentGame(s0)!.actions).toHaveLength(0);
    expect(currentGame(s1)!.actions).toHaveLength(1);
    expect(Object.isFrozen(currentGame(s1)!.actions)).toBe(true);
  });
});

describe("illegal selections", () => {
  it("rejects unknown champions", () => {
    expectErr(applyAction(startedGame(newSeries()), "not-a-champ"), "UNKNOWN_CHAMPION");
  });

  it("rejects banning a champion twice", () => {
    const s = draftAll(startedGame(newSeries()), ["ahri"]);
    expectErr(applyAction(s, "ahri"), "CHAMPION_ALREADY_BANNED");
  });

  it("rejects picking a banned champion", () => {
    const s = draftAll(startedGame(newSeries()), G1.slice(0, 6));
    expectErr(applyAction(s, G1[0]!), "CHAMPION_ALREADY_BANNED");
  });

  it("rejects picking an already picked champion (either side)", () => {
    const s = draftAll(startedGame(newSeries()), G1.slice(0, 7));
    expectErr(applyAction(s, G1[6]!), "CHAMPION_ALREADY_PICKED");
  });

  it("rejects banning a picked champion in phase two", () => {
    const s = draftAll(startedGame(newSeries()), G1.slice(0, 12));
    expectErr(applyAction(s, G1[8]!), "CHAMPION_ALREADY_PICKED");
  });

  it("checkChampion reports the same reasons without changing state", () => {
    const s = draftAll(startedGame(newSeries()), ["ahri"]);
    expectErr(checkChampion(s, "ahri"), "CHAMPION_ALREADY_BANNED");
    expect(checkChampion(s, "azir")).toEqual({ ok: true, value: true });
  });
});

describe("invalid phase transitions", () => {
  it("rejects actions with no game in progress", () => {
    expectErr(applyAction(newSeries(), "ahri"), "NO_GAME_IN_PROGRESS");
  });

  it("rejects starting a game while one is in progress", () => {
    expectErr(startGame(startedGame(newSeries()), { blueTeam: "b" }), "GAME_ALREADY_IN_PROGRESS");
  });

  it("rejects completing a game before the draft is finished", () => {
    const s = draftAll(startedGame(newSeries()), G1.slice(0, 19));
    expectErr(completeGame(s, "a"), "DRAFT_NOT_COMPLETE");
  });

  it("rejects completing when no game exists", () => {
    expectErr(completeGame(newSeries(), "a"), "NO_GAME_IN_PROGRESS");
  });

  it("rejects actions after the draft is complete", () => {
    const s = draftAll(startedGame(newSeries()), G1);
    expectErr(applyAction(s, POOL[50]!), "DRAFT_COMPLETE");
  });

  it("rejects actions after the game result is recorded", () => {
    const s = unwrap(completeGame(draftAll(startedGame(newSeries()), G1), "a"));
    expectErr(applyAction(s, POOL[50]!), "NO_GAME_IN_PROGRESS");
  });

  it("rejects starting a game after the series is decided", () => {
    let s = newSeries({ format: "BO1" });
    s = unwrap(completeGame(draftAll(startedGame(s), G1), "b"));
    expectErr(startGame(s, { blueTeam: "a" }), "SERIES_DECIDED");
  });
});

describe("series scoring", () => {
  it("BO3 ends when a team reaches two wins", () => {
    let s = newSeries({ fearless: "OFF" });
    s = unwrap(completeGame(draftAll(startedGame(s, "a"), G1), "a"));
    expect(seriesScore(s)).toMatchObject({ a: 1, b: 0, decided: false, winner: null });
    s = unwrap(completeGame(draftAll(startedGame(s, "b"), G1), "a"));
    expect(seriesScore(s)).toEqual({ a: 2, b: 0, decided: true, winner: "a", gamesToWin: 2 });
    expectErr(startGame(s, { blueTeam: "a" }), "SERIES_DECIDED");
  });

  it("BO5 goes the distance at 2-2", () => {
    let s = newSeries({ format: "BO5", fearless: "OFF" });
    for (const w of ["a", "b", "a", "b"] as const) s = unwrap(completeGame(draftAll(startedGame(s, w), G1), w));
    expect(seriesScore(s)).toMatchObject({ a: 2, b: 2, decided: false });
    s = unwrap(completeGame(draftAll(startedGame(s, "a"), G1), "b"));
    expect(seriesScore(s)).toMatchObject({ a: 2, b: 3, decided: true, winner: "b" });
  });
});

describe("undo", () => {
  it("restores availability of the undone champion", () => {
    let s = draftAll(startedGame(newSeries()), ["ahri"]);
    expect(availability(s, "RED", "BAN").find((x) => x.championId === "ahri")).toMatchObject({ available: false, reason: "BANNED_THIS_GAME" });
    s = unwrap(undo(s));
    expect(currentStep(s)).toMatchObject({ step: 1, side: "BLUE" });
    expect(availability(s, "BLUE", "BAN").find((x) => x.championId === "ahri")).toEqual({ championId: "ahri", available: true });
  });

  it("works on a complete-but-unfinished draft and clears the undone pick's role", () => {
    let s = draftAll(startedGame(newSeries()), G1);
    const lastRed = G1[19]!;
    s = unwrap(assignRole(s, 0, "RED", lastRed, "SUPPORT"));
    s = unwrap(undo(s));
    expect(currentGame(s)!.roles.RED.SUPPORT).toBeUndefined();
    expect(isGameComplete(s)).toBe(false);
  });

  it("has nothing to undo at the start of a game or after the result", () => {
    expectErr(undo(startedGame(newSeries())), "NOTHING_TO_UNDO");
    expectErr(undo(newSeries()), "NOTHING_TO_UNDO");
    const done = unwrap(completeGame(draftAll(startedGame(newSeries()), G1), "a"));
    expectErr(undo(done), "NOTHING_TO_UNDO");
  });
});

describe("role assignment", () => {
  const drafted = () => draftAll(startedGame(newSeries()), G1);
  const bluePick = G1[6]!;
  const bluePick2 = G1[9]!;
  const redPick = G1[7]!;

  it("assigns roles to a side's own picks", () => {
    const s = unwrap(assignRole(drafted(), 0, "BLUE", bluePick, "MID"));
    expect(currentGame(s)!.roles.BLUE).toEqual({ MID: bluePick });
  });

  it("rejects assigning a champion the side did not pick", () => {
    expectErr(assignRole(drafted(), 0, "BLUE", redPick, "MID"), "INVALID_ROLE_ASSIGNMENT");
    expectErr(assignRole(drafted(), 0, "BLUE", G1[0]!, "MID"), "INVALID_ROLE_ASSIGNMENT"); // a ban
  });

  it("keeps roles unique per side and moves a champion that is reassigned", () => {
    let s = unwrap(assignRole(drafted(), 0, "BLUE", bluePick, "MID"));
    expectErr(assignRole(s, 0, "BLUE", bluePick2, "MID"), "INVALID_ROLE_ASSIGNMENT");
    s = unwrap(assignRole(s, 0, "BLUE", bluePick, "TOP"));
    expect(currentGame(s)!.roles.BLUE).toEqual({ TOP: bluePick });
    s = unwrap(assignRole(s, 0, "RED", redPick, "MID")); // same role, other side is fine
    expect(currentGame(s)!.roles.RED).toEqual({ MID: redPick });
  });

  it("rejects missing games and allows clearing roles", () => {
    expectErr(assignRole(drafted(), 3, "BLUE", bluePick, "MID"), "INVALID_ROLE_ASSIGNMENT");
    let s = unwrap(assignRole(drafted(), 0, "BLUE", bluePick, "MID"));
    s = unwrap(clearRole(s, 0, "BLUE", "MID"));
    expect(currentGame(s)!.roles.BLUE).toEqual({});
  });
});
