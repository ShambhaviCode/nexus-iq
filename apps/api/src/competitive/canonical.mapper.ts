import type { CanonicalMatch } from "@nexus/shared";
import type { MatchWithChildren } from "./competitive.repository";

/** Maps persisted rows back into the canonical shape the analytics service consumes (with DB ids). */
export function toCanonicalMatch(m: MatchWithChildren): CanonicalMatch {
  const sideOf = (side: "BLUE" | "RED") => {
    const stats = m.teamStats.find((t) => t.side === side);
    const teamId = side === "BLUE" ? m.blueTeamId : m.redTeamId;
    const team = side === "BLUE" ? m.blueTeam : m.redTeam;
    return {
      side,
      teamId,
      name: team.name,
      shortName: team.shortName,
      won: m.winnerTeamId === teamId,
      bans: stats?.bans ?? [],
      stats: {
        kills: stats?.kills ?? null,
        deaths: stats?.deaths ?? null,
        towers: stats?.towers ?? null,
        inhibitors: stats?.inhibitors ?? null,
        dragons: stats?.dragons ?? null,
        heralds: stats?.heralds ?? null,
        voidGrubs: stats?.voidGrubs ?? null,
        barons: stats?.barons ?? null,
        elders: stats?.elders ?? null,
        firstBlood: stats?.firstBlood ?? null,
        firstTower: stats?.firstTower ?? null,
        firstDragon: stats?.firstDragon ?? null,
        firstHerald: stats?.firstHerald ?? null,
        firstBaron: stats?.firstBaron ?? null,
        goldAt10: stats?.goldAt10 ?? null,
        goldAt15: stats?.goldAt15 ?? null,
        goldAt20: stats?.goldAt20 ?? null,
        totalGold: stats?.totalGold ?? null,
      },
      players: m.participants
        .filter((p) => p.side === side)
        .map((p) => ({
          playerId: p.playerId,
          handle: p.player.handle,
          role: p.role,
          champion: p.champion,
          kills: p.kills,
          deaths: p.deaths,
          assists: p.assists,
          cs: p.cs,
          gold: p.gold,
          damageToChampions: p.damageToChampions,
          visionScore: p.visionScore,
          csAt10: p.csAt10,
          goldAt10: p.goldAt10,
        })),
    };
  };

  return {
    id: m.id,
    externalId: m.sourceExternalId,
    tournament: { name: m.tournament.name, season: m.tournament.season || null, region: m.tournament.region },
    series: m.series && m.gameNumber ? { externalId: m.series.sourceExternalId, format: m.series.format, gameNumber: m.gameNumber } : null,
    patch: m.patch,
    playedAt: m.playedAt.toISOString(),
    durationSeconds: m.durationSeconds,
    teams: [sideOf("BLUE"), sideOf("RED")],
    draft: m.hasDraft ? m.draftActions.map((d) => ({ sequence: d.sequence, side: d.side, action: d.action, champion: d.champion })) : null,
    goldTimeline: m.hasGoldTimeline ? m.goldFrames.map((g) => ({ minute: g.minute, blue: g.blueGold, red: g.redGold })) : null,
    events: m.hasEvents
      ? m.events.map((e) => ({ timestampSeconds: e.timestampSeconds, type: e.type, side: e.side, subtype: e.subtype, count: e.count }))
      : null,
  };
}
