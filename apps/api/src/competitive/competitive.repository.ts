import { Inject, Injectable } from "@nestjs/common";
import { Prisma, type PrismaClient } from "@nexus/database";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import type { WorkspaceScope } from "../workspaces/workspace-scope";

export const matchWithChildrenInclude = {
  tournament: true,
  series: true,
  blueTeam: { select: { id: true, name: true, shortName: true } },
  redTeam: { select: { id: true, name: true, shortName: true } },
  teamStats: true,
  participants: { include: { player: { select: { handle: true } } }, orderBy: [{ side: "asc" }, { role: "asc" }] },
  draftActions: { orderBy: { sequence: "asc" } },
  events: { orderBy: { timestampSeconds: "asc" } },
  goldFrames: { orderBy: { minute: "asc" } },
} satisfies Prisma.MatchInclude;

export type MatchWithChildren = Prisma.MatchGetPayload<{ include: typeof matchWithChildrenInclude }>;

export const matchListSelect = {
  id: true,
  playedAt: true,
  patch: true,
  durationSeconds: true,
  winnerTeamId: true,
  isDemo: true,
  hasGoldTimeline: true,
  hasEvents: true,
  hasDraft: true,
  gameNumber: true,
  tournament: { select: { name: true } },
  series: { select: { format: true } },
  blueTeam: { select: { id: true, name: true, shortName: true } },
  redTeam: { select: { id: true, name: true, shortName: true } },
} satisfies Prisma.MatchSelect;
export type MatchListRow = Prisma.MatchGetPayload<{ select: typeof matchListSelect }>;

export interface AnalysisWindow {
  patches: string[];
  from?: string;
  to?: string;
  lastN?: number;
}

export interface TeamAggregateRow {
  id: string;
  name: string;
  short_name: string | null;
  is_demo: boolean;
  games: number;
  wins: number;
  last_played_at: Date | null;
  patches: string[];
}

/**
 * Tenant-scoped read access to competitive data. Every method requires a WorkspaceScope and filters
 * by its workspaceId; there is deliberately no unscoped query method.
 */
@Injectable()
export class CompetitiveRepository {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async teamAggregates(scope: WorkspaceScope, teamId?: string): Promise<TeamAggregateRow[]> {
    const teamFilter = teamId ? Prisma.sql`AND t.id = ${teamId}::uuid` : Prisma.empty;
    return this.prisma.$queryRaw<TeamAggregateRow[]>`
      SELECT t.id, t.name, t.short_name, t.is_demo,
             count(s.id)::int AS games,
             (count(*) FILTER (WHERE s.won))::int AS wins,
             max(m.played_at) AS last_played_at,
             coalesce(array_agg(DISTINCT m.patch ORDER BY m.patch) FILTER (WHERE m.patch IS NOT NULL), '{}') AS patches
      FROM teams t
      LEFT JOIN match_team_stats s ON s.team_id = t.id AND s.workspace_id = t.workspace_id
      LEFT JOIN matches m ON m.id = s.match_id AND m.workspace_id = t.workspace_id
      WHERE t.workspace_id = ${scope.workspaceId}::uuid ${teamFilter}
      GROUP BY t.id
      ORDER BY t.name`;
  }

  roster(scope: WorkspaceScope, teamId: string) {
    return this.prisma.$queryRaw<{ id: string; handle: string; primary_role: string; games: number }[]>`
      SELECT p.id, p.handle, p.primary_role::text AS primary_role, count(mp.id)::int AS games
      FROM players p
      LEFT JOIN match_participants mp ON mp.player_id = p.id AND mp.workspace_id = p.workspace_id AND mp.team_id = p.current_team_id
      WHERE p.workspace_id = ${scope.workspaceId}::uuid AND p.current_team_id = ${teamId}::uuid
      GROUP BY p.id
      ORDER BY array_position(ARRAY['TOP','JUNGLE','MID','BOTTOM','SUPPORT'], p.primary_role::text), p.handle`;
  }

  async listPlayers(scope: WorkspaceScope, teamId?: string) {
    return this.prisma.player.findMany({
      where: { workspaceId: scope.workspaceId, ...(teamId ? { currentTeamId: teamId } : {}) },
      include: { currentTeam: { select: { id: true, name: true, shortName: true } }, _count: { select: { participants: true } } },
      orderBy: [{ currentTeam: { name: "asc" } }, { primaryRole: "asc" }, { handle: "asc" }],
    });
  }

  findPlayer(scope: WorkspaceScope, playerId: string) {
    return this.prisma.player.findFirst({
      where: { id: playerId, workspaceId: scope.workspaceId },
      include: { currentTeam: { select: { id: true, name: true, shortName: true } }, _count: { select: { participants: true } } },
    });
  }

  playerGames(scope: WorkspaceScope, playerId: string) {
    return this.prisma.matchParticipant.findMany({
      where: { workspaceId: scope.workspaceId, playerId },
      include: {
        match: { select: { id: true, playedAt: true, patch: true, durationSeconds: true, blueTeam: { select: { name: true } }, redTeam: { select: { name: true } } } },
      },
      orderBy: { match: { playedAt: "desc" } },
    });
  }

  async listMatches(
    scope: WorkspaceScope,
    filter: { teamId?: string; patch?: string; from?: string; to?: string },
    page: { skip: number; take: number },
  ): Promise<{ items: MatchListRow[]; total: number }> {
    const where = this.matchWhere(scope, filter.teamId ? [filter.teamId] : [], {
      patches: filter.patch ? [filter.patch] : [],
      from: filter.from,
      to: filter.to,
    });
    const [items, total] = await this.prisma.$transaction([
      this.prisma.match.findMany({ where, select: matchListSelect, orderBy: [{ playedAt: "desc" }, { id: "desc" }], skip: page.skip, take: page.take }),
      this.prisma.match.count({ where }),
    ]);
    return { items, total };
  }

  findMatch(scope: WorkspaceScope, matchId: string) {
    return this.prisma.match.findFirst({
      where: { id: matchId, workspaceId: scope.workspaceId },
      include: { ...matchWithChildrenInclude, importBatch: { select: { id: true, fileName: true, createdAt: true } } },
    });
  }

  /** Full match data for analysis. `teamIds` matches games involving ANY of the teams. */
  async matchesForAnalysis(scope: WorkspaceScope, teamIds: string[], window: AnalysisWindow): Promise<MatchWithChildren[]> {
    const rows = await this.prisma.match.findMany({
      where: this.matchWhere(scope, teamIds, window),
      include: matchWithChildrenInclude,
      orderBy: [{ playedAt: "desc" }, { id: "desc" }],
      take: window.lastN ?? 500,
    });
    return rows.reverse(); // chronological
  }

  async overview(scope: WorkspaceScope) {
    const ws = scope.workspaceId;
    const [matches, teams, players, tournaments, coverage, patches, demo, lastImport, issues, recent] = await this.prisma.$transaction([
      this.prisma.match.count({ where: { workspaceId: ws } }),
      this.prisma.team.count({ where: { workspaceId: ws } }),
      this.prisma.player.count({ where: { workspaceId: ws } }),
      this.prisma.tournament.count({ where: { workspaceId: ws } }),
      this.prisma.match.aggregate({ where: { workspaceId: ws }, _min: { playedAt: true }, _max: { playedAt: true } }),
      this.prisma.match.groupBy({ by: ["patch"], where: { workspaceId: ws }, _count: { _all: true }, orderBy: { patch: "desc" } }),
      this.prisma.match.count({ where: { workspaceId: ws, isDemo: true } }),
      this.prisma.importBatch.findFirst({ where: { workspaceId: ws }, orderBy: { createdAt: "desc" } }),
      this.prisma.dataQualityIssue.groupBy({ by: ["severity"], where: { workspaceId: ws }, _count: { _all: true }, orderBy: { severity: "asc" } }),
      this.prisma.match.findMany({ where: { workspaceId: ws }, select: matchListSelect, orderBy: { playedAt: "desc" }, take: 6 }),
    ]);
    const [withGold, withEvents, withDraft] = await this.prisma.$transaction([
      this.prisma.match.count({ where: { workspaceId: ws, hasGoldTimeline: true } }),
      this.prisma.match.count({ where: { workspaceId: ws, hasEvents: true } }),
      this.prisma.match.count({ where: { workspaceId: ws, hasDraft: true } }),
    ]);
    return { matches, teams, players, tournaments, coverage, patches, demo, lastImport, issues, recent, withGold, withEvents, withDraft };
  }

  private matchWhere(scope: WorkspaceScope, teamIds: string[], window: AnalysisWindow): Prisma.MatchWhereInput {
    return {
      workspaceId: scope.workspaceId,
      ...(teamIds.length > 0 ? { OR: [{ blueTeamId: { in: teamIds } }, { redTeamId: { in: teamIds } }] } : {}),
      ...(window.patches.length > 0 ? { patch: { in: window.patches } } : {}),
      ...(window.from || window.to
        ? { playedAt: { ...(window.from ? { gte: new Date(window.from) } : {}), ...(window.to ? { lte: new Date(window.to) } : {}) } }
        : {}),
    };
  }
}
