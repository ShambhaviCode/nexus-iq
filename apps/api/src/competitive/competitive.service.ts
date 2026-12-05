import { Injectable } from "@nestjs/common";
import { playerRoleSchema } from "@nexus/shared";
import type {
  MatchDetail,
  MatchFilterQuery,
  MatchListItem,
  PlayerDetail,
  PlayerSummary,
  TeamDetail,
  TeamSummary,
  WorkspaceOverview,
} from "@nexus/shared";
import { NotFoundError } from "../common/errors/app-error";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { CompetitiveRepository, type MatchListRow, type TeamAggregateRow } from "./competitive.repository";

const TEAM_NOT_FOUND = () => new NotFoundError("TEAM_NOT_FOUND", "Team not found");
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export function toMatchListItem(m: MatchListRow): MatchListItem {
  return {
    id: m.id,
    playedAt: m.playedAt.toISOString(),
    patch: m.patch,
    durationSeconds: m.durationSeconds,
    tournament: m.tournament.name,
    seriesFormat: m.series?.format ?? null,
    gameNumber: m.gameNumber,
    blueTeam: m.blueTeam,
    redTeam: m.redTeam,
    winnerTeamId: m.winnerTeamId,
    isDemo: m.isDemo,
    hasGoldTimeline: m.hasGoldTimeline,
    hasEvents: m.hasEvents,
    hasDraft: m.hasDraft,
  };
}

function toTeamSummary(r: TeamAggregateRow): TeamSummary {
  return {
    id: r.id,
    name: r.name,
    shortName: r.short_name,
    isDemo: r.is_demo,
    games: r.games,
    wins: r.wins,
    losses: r.games - r.wins,
    lastPlayedAt: r.last_played_at?.toISOString() ?? null,
    patches: r.patches,
  };
}

/** Read models for teams, players, matches and the workspace overview. All queries are workspace-scoped. */
@Injectable()
export class CompetitiveService {
  constructor(private readonly repo: CompetitiveRepository) {}

  async overview(scope: WorkspaceScope): Promise<WorkspaceOverview> {
    scope.require("VIEWER");
    const o = await this.repo.overview(scope);
    const count = (sev: string) => {
      const row = o.issues.find((i) => i.severity === sev);
      return row?._count && typeof row._count === "object" ? (row._count._all ?? 0) : 0;
    };
    return {
      counts: { matches: o.matches, teams: o.teams, players: o.players, tournaments: o.tournaments },
      coverage: {
        firstPlayedAt: o.coverage._min.playedAt?.toISOString() ?? null,
        lastPlayedAt: o.coverage._max.playedAt?.toISOString() ?? null,
        patches: o.patches.map((p) => ({ patch: p.patch, games: typeof p._count === "object" ? (p._count._all ?? 0) : 0 })),
        withGoldTimeline: o.withGold,
        withEvents: o.withEvents,
        withDraft: o.withDraft,
      },
      containsDemoData: o.demo > 0,
      lastImport: o.lastImport
        ? {
            id: o.lastImport.id,
            status: o.lastImport.status,
            fileName: o.lastImport.fileName,
            createdAt: o.lastImport.createdAt.toISOString(),
            finishedAt: o.lastImport.finishedAt?.toISOString() ?? null,
          }
        : null,
      openIssues: { errors: count("ERROR"), warnings: count("WARNING") },
      recentMatches: o.recent.map(toMatchListItem),
    };
  }

  async teams(scope: WorkspaceScope): Promise<TeamSummary[]> {
    scope.require("VIEWER");
    return (await this.repo.teamAggregates(scope)).map(toTeamSummary);
  }

  async team(scope: WorkspaceScope, teamId: string): Promise<TeamDetail> {
    scope.require("VIEWER");
    const [row] = await this.repo.teamAggregates(scope, teamId);
    if (!row) throw TEAM_NOT_FOUND();
    const roster = await this.repo.roster(scope, teamId);
    return {
      ...toTeamSummary(row),
      roster: roster.map((p) => ({ id: p.id, handle: p.handle, primaryRole: playerRoleSchema.parse(p.primary_role), games: p.games })),
    };
  }

  /** Throws TEAM_NOT_FOUND unless the team belongs to the scope's workspace. */
  async assertTeam(scope: WorkspaceScope, teamId: string): Promise<{ id: string; name: string }> {
    const [row] = await this.repo.teamAggregates(scope, teamId);
    if (!row) throw TEAM_NOT_FOUND();
    return { id: row.id, name: row.name };
  }

  async players(scope: WorkspaceScope, teamId?: string): Promise<PlayerSummary[]> {
    scope.require("VIEWER");
    return (await this.repo.listPlayers(scope, teamId)).map((p) => ({
      id: p.id,
      handle: p.handle,
      primaryRole: p.primaryRole,
      isDemo: p.isDemo,
      team: p.currentTeam,
      games: p._count.participants,
    }));
  }

  async player(scope: WorkspaceScope, playerId: string): Promise<PlayerDetail> {
    scope.require("VIEWER");
    const p = await this.repo.findPlayer(scope, playerId);
    if (!p) throw new NotFoundError("PLAYER_NOT_FOUND", "Player not found");
    const games = await this.repo.playerGames(scope, playerId);

    const pool = new Map<string, { games: number; wins: number; k: number; d: number; a: number }>();
    let k = 0, d = 0, a = 0, wins = 0, cs = 0, csMinutes = 0, dmg = 0, dmgMinutes = 0, vis = 0, visMinutes = 0;
    for (const g of games) {
      const mins = g.match.durationSeconds / 60;
      k += g.kills; d += g.deaths; a += g.assists;
      if (g.won) wins++;
      if (g.cs !== null) { cs += g.cs; csMinutes += mins; }
      if (g.damageToChampions !== null) { dmg += g.damageToChampions; dmgMinutes += mins; }
      if (g.visionScore !== null) { vis += g.visionScore; visMinutes += mins; }
      const e = pool.get(g.champion) ?? { games: 0, wins: 0, k: 0, d: 0, a: 0 };
      e.games++; if (g.won) e.wins++; e.k += g.kills; e.d += g.deaths; e.a += g.assists;
      pool.set(g.champion, e);
    }
    const kda = (kk: number, dd: number, aa: number) => round((kk + aa) / Math.max(1, dd));
    return {
      id: p.id,
      handle: p.handle,
      primaryRole: p.primaryRole,
      isDemo: p.isDemo,
      team: p.currentTeam,
      games: games.length,
      championPool: [...pool.entries()]
        .map(([champion, e]) => ({ champion, games: e.games, wins: e.wins, kda: kda(e.k, e.d, e.a) }))
        .sort((x, y) => y.games - x.games || y.wins - x.wins || x.champion.localeCompare(y.champion)),
      averages: {
        games: games.length,
        kda: games.length ? kda(k, d, a) : null,
        winRate: games.length ? round(wins / games.length, 4) : null,
        csPerMinute: csMinutes ? round(cs / csMinutes) : null,
        damagePerMinute: dmgMinutes ? round(dmg / dmgMinutes, 1) : null,
        visionPerMinute: visMinutes ? round(vis / visMinutes) : null,
      },
      recentGames: games.slice(0, 20).map((g) => ({
        matchId: g.match.id,
        playedAt: g.match.playedAt.toISOString(),
        patch: g.match.patch,
        opponent: g.side === "BLUE" ? g.match.redTeam.name : g.match.blueTeam.name,
        side: g.side,
        role: g.role,
        champion: g.champion,
        won: g.won,
        kills: g.kills,
        deaths: g.deaths,
        assists: g.assists,
        cs: g.cs,
        gold: g.gold,
        damageToChampions: g.damageToChampions,
        visionScore: g.visionScore,
        durationSeconds: g.match.durationSeconds,
      })),
    };
  }

  async matches(scope: WorkspaceScope, q: MatchFilterQuery) {
    scope.require("VIEWER");
    const { items, total } = await this.repo.listMatches(scope, q, { skip: (q.page - 1) * q.pageSize, take: q.pageSize });
    return { items: items.map(toMatchListItem), total, page: q.page, pageSize: q.pageSize };
  }

  async match(scope: WorkspaceScope, matchId: string): Promise<MatchDetail> {
    scope.require("VIEWER");
    const m = await this.repo.findMatch(scope, matchId);
    if (!m) throw new NotFoundError("MATCH_NOT_FOUND", "Match not found");
    const base = toMatchListItem({ ...m, tournament: { name: m.tournament.name }, series: m.series ? { format: m.series.format } : null });
    return {
      ...base,
      sides: (["BLUE", "RED"] as const).map((side) => {
        const st = m.teamStats.find((t) => t.side === side);
        const noBans: string[] = [];
        const team = side === "BLUE" ? m.blueTeam : m.redTeam;
        const { id: _id, matchId: _m, workspaceId: _w, teamId: _t, side: _s, won: _won, bans, ...stats } = st ?? { id: "", matchId: "", workspaceId: "", teamId: "", side, won: false, bans: noBans };
        return {
          side,
          teamId: team.id,
          teamName: team.name,
          won: m.winnerTeamId === team.id,
          stats,
          bans: bans ?? [],
          participants: m.participants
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
            })),
        };
      }),
      draft: m.draftActions.map((d) => ({ sequence: d.sequence, side: d.side, action: d.action, champion: d.champion })),
      events: m.events.map((e) => ({ timestampSeconds: e.timestampSeconds, type: e.type, side: e.side, subtype: e.subtype, count: e.count })),
      goldTimeline: m.goldFrames.map((g) => ({ minute: g.minute, blue: g.blueGold, red: g.redGold })),
      provenance: {
        importBatchId: m.importBatch.id,
        sourceProvider: m.sourceProvider,
        sourceExternalId: m.sourceExternalId,
        fileName: m.importBatch.fileName,
        importedAt: m.importBatch.createdAt.toISOString(),
      },
    };
  }
}
