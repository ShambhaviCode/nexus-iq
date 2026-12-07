export interface ChampionBanStats {
  readonly champion: string;
  readonly games: number;
  readonly wins: number;
}

export interface BanSuggestion extends ChampionBanStats {
  readonly score: number;
  readonly reason: string;
}

export interface SuggestBansInput {
  readonly opponentPool: readonly ChampionBanStats[];
  readonly unavailable: readonly string[];
  readonly minGames?: number;
  readonly limit?: number;
}

/** Rank opponent champions by games played and smoothed win rate. Champion identifiers must match the unavailable list. */
export function suggestBans(input: SuggestBansInput): BanSuggestion[] {
  const { opponentPool, minGames = 3, limit = 5, unavailable } = input;
  const excluded = new Set(unavailable);
  return opponentPool
    .filter(({ champion, games }) => games >= minGames && !excluded.has(champion))
    .map(({ champion, games, wins }) => ({
      champion,
      games,
      wins,
      score: Math.round((games * (wins + 1) / (games + 2)) * 1000) / 1000,
      reason: `Picked ${games} times, won ${wins} (${games === 0 ? 0 : Math.round(wins / games * 100)}%)`,
    }))
    .sort((a, b) => b.score - a.score || b.games - a.games || (a.champion < b.champion ? -1 : a.champion > b.champion ? 1 : 0))
    .slice(0, Math.max(0, limit));
}