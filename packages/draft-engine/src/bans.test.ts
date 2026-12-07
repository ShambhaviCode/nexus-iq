import { type BanSuggestion, type ChampionBanStats, type SuggestBansInput, suggestBans } from "./index";

describe("suggestBans", () => {
  it("scores and explains picks using a smoothed win rate", () => {
    const stats: readonly ChampionBanStats[] = [{ champion: "ahri", games: 7, wins: 5 }];
    const result: BanSuggestion[] = suggestBans({ opponentPool: stats, unavailable: [] });
    expect(result).toEqual([{ champion: "ahri", games: 7, wins: 5, score: 4.667, reason: "Picked 7 times, won 5 (71%)" }]);
    expect(stats).toEqual([{ champion: "ahri", games: 7, wins: 5 }]);
  });

  it("excludes unavailable champions and those below the minimum games threshold", () => {
    const stats = [
      { champion: "ahri", games: 2, wins: 2 },
      { champion: "jinx", games: 3, wins: 1 },
      { champion: "lux", games: 10, wins: 10 },
    ];
    expect(suggestBans({ opponentPool: stats, unavailable: ["lux"] }).map((s) => s.champion)).toEqual(["jinx"]);
    const input: SuggestBansInput = { opponentPool: stats, minGames: 2, unavailable: ["lux"] };
    expect(suggestBans(input).map((s) => s.champion)).toEqual(["ahri", "jinx"]);
    expect(suggestBans({ opponentPool: stats, unavailable: [], minGames: 11 })).toEqual([]);
  });

  it("sorts by score, then games, then champion", () => {
    const stats = [
      { champion: "zilean", games: 3, wins: 3 },
      { champion: "ahri", games: 3, wins: 3 },
      { champion: "jinx", games: 8, wins: 2 },
      { champion: "lux", games: 7, wins: 5 },
    ];
    expect(suggestBans({ opponentPool: stats, unavailable: [] }).map((s) => s.champion)).toEqual(["lux", "jinx", "ahri", "zilean"]);
    expect(stats.map((s) => s.champion)).toEqual(["zilean", "ahri", "jinx", "lux"]);
  });

  it("breaks ties on rounded scores using games played", () => {
    const result = suggestBans({ opponentPool: [
      { champion: "ahri", games: 31, wins: 23 },
      { champion: "jinx", games: 99, wins: 22 },
    ], unavailable: [] });
    expect(result.map((s) => [s.champion, s.score])).toEqual([["jinx", 22.545], ["ahri", 22.545]]);
  });

  it("returns no suggestions for empty input", () => {
    expect(suggestBans({ opponentPool: [], unavailable: [] })).toEqual([]);
  });

  it("applies the default and custom limits after ranking and filtering", () => {
    const stats = Array.from({ length: 7 }, (_, i) => ({ champion: `champion${i}`, games: i + 3, wins: i + 3 }));
    expect(suggestBans({ opponentPool: stats, unavailable: [] }).map((s) => s.champion)).toEqual(["champion6", "champion5", "champion4", "champion3", "champion2"]);
    expect(suggestBans({ opponentPool: stats, limit: 2, unavailable: ["champion6"] }).map((s) => s.champion)).toEqual(["champion5", "champion4"]);
    expect(suggestBans({ opponentPool: stats, unavailable: [], limit: 0 })).toEqual([]);
    expect(suggestBans({ opponentPool: stats, unavailable: [], limit: -1 })).toEqual([]);
  });

  it("handles zero games when the threshold is lowered", () => {
    expect(suggestBans({ opponentPool: [{ champion: "ahri", games: 0, wins: 0 }], unavailable: [], minGames: 0 })).toEqual([
      { champion: "ahri", games: 0, wins: 0, score: 0, reason: "Picked 0 times, won 0 (0%)" },
    ]);
  });
});