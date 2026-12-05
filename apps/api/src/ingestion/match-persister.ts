import { createHash } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@nexus/database";
import type { CanonicalMatch } from "@nexus/shared";
import { normalizeName } from "../competitive/normalize-name";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";

export type PersistOutcome = "CREATED" | "UPDATED" | "SKIPPED";

/** Stable JSON (sorted keys) so the content hash does not depend on key order. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function matchContentHash(match: CanonicalMatch): string {
  const { id: _id, ...content } = match;
  return createHash("sha256").update(stableStringify(content)).digest("hex");
}

interface PersistContext {
  workspaceId: string;
  importBatchId: string;
  provider: string;
  isDemo: boolean;
}

/**
 * Idempotent persistence of one canonical match. Natural key: (workspace, provider, externalId).
 * Unchanged content (same hash) → SKIPPED; changed content → children rebuilt in one transaction (UPDATED).
 * Teams/players/tournaments are resolved by normalised name within the workspace.
 */
@Injectable()
export class MatchPersister {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async persist(ctx: PersistContext, match: CanonicalMatch): Promise<PersistOutcome> {
    const contentHash = matchContentHash(match);
    const key = { workspaceId: ctx.workspaceId, sourceProvider: ctx.provider, sourceExternalId: match.externalId };
    const existing = await this.prisma.match.findUnique({
      where: { workspaceId_sourceProvider_sourceExternalId: key },
      select: { id: true, contentHash: true },
    });
    if (existing?.contentHash === contentHash) return "SKIPPED";

    return this.prisma.$transaction(async (tx) => {
      const tournament = await this.upsertTournament(tx, ctx, match);
      const seriesId = match.series ? await this.upsertSeries(tx, ctx, match, tournament) : null;
      const [blueIn, redIn] = this.orderedTeams(match);
      const blueTeamId = await this.upsertTeam(tx, ctx, blueIn.name, blueIn.shortName ?? null);
      const redTeamId = await this.upsertTeam(tx, ctx, redIn.name, redIn.shortName ?? null);
      const teamIdBySide = { BLUE: blueTeamId, RED: redTeamId } as const;
      const winnerTeamId = blueIn.won ? blueTeamId : redTeamId;

      const data = {
        tournamentId: tournament,
        seriesId,
        gameNumber: match.series?.gameNumber ?? null,
        patch: match.patch,
        playedAt: new Date(match.playedAt),
        durationSeconds: match.durationSeconds,
        blueTeamId,
        redTeamId,
        winnerTeamId,
        importBatchId: ctx.importBatchId,
        contentHash,
        isDemo: ctx.isDemo,
        hasDraft: (match.draft?.length ?? 0) > 0,
        hasGoldTimeline: (match.goldTimeline?.length ?? 0) > 0,
        hasEvents: (match.events?.length ?? 0) > 0,
      };

      let matchId: string;
      if (existing) {
        matchId = existing.id;
        // Sequential: an interactive transaction holds one connection, which cannot run queries concurrently.
        await tx.matchTeamStats.deleteMany({ where: { matchId } });
        await tx.matchParticipant.deleteMany({ where: { matchId } });
        await tx.matchDraftAction.deleteMany({ where: { matchId } });
        await tx.matchEvent.deleteMany({ where: { matchId } });
        await tx.goldFrame.deleteMany({ where: { matchId } });
        await tx.match.update({ where: { id: matchId }, data, select: { id: true } });
      } else {
        matchId = (await tx.match.create({ data: { ...data, workspaceId: ctx.workspaceId, sourceProvider: ctx.provider, sourceExternalId: match.externalId }, select: { id: true } })).id;
      }

      const ws = ctx.workspaceId;
      await tx.matchTeamStats.createMany({
        data: [blueIn, redIn].map((t) => ({
          matchId,
          workspaceId: ws,
          teamId: teamIdBySide[t.side],
          side: t.side,
          won: t.won,
          kills: t.stats.kills ?? null,
          deaths: t.stats.deaths ?? null,
          towers: t.stats.towers ?? null,
          inhibitors: t.stats.inhibitors ?? null,
          dragons: t.stats.dragons ?? null,
          heralds: t.stats.heralds ?? null,
          voidGrubs: t.stats.voidGrubs ?? null,
          barons: t.stats.barons ?? null,
          elders: t.stats.elders ?? null,
          firstBlood: t.stats.firstBlood ?? null,
          firstTower: t.stats.firstTower ?? null,
          firstDragon: t.stats.firstDragon ?? null,
          firstHerald: t.stats.firstHerald ?? null,
          firstBaron: t.stats.firstBaron ?? null,
          goldAt10: t.stats.goldAt10 ?? null,
          goldAt15: t.stats.goldAt15 ?? null,
          goldAt20: t.stats.goldAt20 ?? null,
          totalGold: t.stats.totalGold ?? null,
          bans: t.bans ?? [],
        })),
      });

      const participants: Prisma.MatchParticipantCreateManyInput[] = [];
      for (const t of [blueIn, redIn]) {
        for (const p of t.players) {
          const playerId = await this.upsertPlayer(tx, ctx, p.handle, p.role, teamIdBySide[t.side]);
          participants.push({
            matchId,
            workspaceId: ws,
            teamId: teamIdBySide[t.side],
            playerId,
            side: t.side,
            role: p.role,
            champion: p.champion,
            won: t.won,
            kills: p.kills,
            deaths: p.deaths,
            assists: p.assists,
            cs: p.cs ?? null,
            gold: p.gold ?? null,
            damageToChampions: p.damageToChampions ?? null,
            visionScore: p.visionScore ?? null,
            csAt10: p.csAt10 ?? null,
            goldAt10: p.goldAt10 ?? null,
          });
        }
      }
      await tx.matchParticipant.createMany({ data: participants });

      if (match.draft?.length) {
        await tx.matchDraftAction.createMany({
          data: match.draft.map((d) => ({ matchId, workspaceId: ws, teamId: teamIdBySide[d.side], sequence: d.sequence, side: d.side, action: d.action, champion: d.champion })),
        });
      }
      if (match.events?.length) {
        await tx.matchEvent.createMany({
          data: match.events.map((e) => ({
            matchId,
            workspaceId: ws,
            teamId: teamIdBySide[e.side],
            side: e.side,
            type: e.type,
            timestampSeconds: e.timestampSeconds,
            subtype: e.subtype ?? null,
            count: e.count ?? null,
          })),
        });
      }
      if (match.goldTimeline?.length) {
        await tx.goldFrame.createMany({
          data: match.goldTimeline.map((g) => ({ matchId, workspaceId: ws, minute: g.minute, blueGold: g.blue, redGold: g.red })),
        });
      }
      return existing ? "UPDATED" : "CREATED";
    });
  }

  private orderedTeams(match: CanonicalMatch) {
    const blue = match.teams.find((t) => t.side === "BLUE");
    const red = match.teams.find((t) => t.side === "RED");
    if (!blue || !red) throw new Error(`Match ${match.externalId} must have one BLUE and one RED team`);
    return [blue, red] as const;
  }

  private async upsertTournament(tx: Prisma.TransactionClient, ctx: PersistContext, m: CanonicalMatch): Promise<string> {
    const normalizedName = normalizeName(m.tournament.name);
    const season = m.tournament.season ?? "";
    const row = await tx.tournament.upsert({
      where: { workspaceId_normalizedName_season: { workspaceId: ctx.workspaceId, normalizedName, season } },
      create: { workspaceId: ctx.workspaceId, name: m.tournament.name, normalizedName, season, region: m.tournament.region ?? null },
      update: {},
      select: { id: true },
    });
    return row.id;
  }

  private async upsertSeries(tx: Prisma.TransactionClient, ctx: PersistContext, m: CanonicalMatch, tournamentId: string): Promise<string | null> {
    if (!m.series) return null;
    const row = await tx.series.upsert({
      where: { workspaceId_sourceProvider_sourceExternalId: { workspaceId: ctx.workspaceId, sourceProvider: ctx.provider, sourceExternalId: m.series.externalId } },
      create: { workspaceId: ctx.workspaceId, tournamentId, format: m.series.format, sourceProvider: ctx.provider, sourceExternalId: m.series.externalId },
      update: {},
      select: { id: true },
    });
    return row.id;
  }

  private async upsertTeam(tx: Prisma.TransactionClient, ctx: PersistContext, name: string, shortName: string | null): Promise<string> {
    const normalizedName = normalizeName(name);
    const row = await tx.team.upsert({
      where: { workspaceId_normalizedName: { workspaceId: ctx.workspaceId, normalizedName } },
      create: { workspaceId: ctx.workspaceId, name, normalizedName, shortName, isDemo: ctx.isDemo },
      // Real data for a team clears its demo flag; demo data never marks a real team as demo.
      update: { ...(shortName ? { shortName } : {}), ...(ctx.isDemo ? {} : { isDemo: false }) },
      select: { id: true },
    });
    return row.id;
  }

  private async upsertPlayer(
    tx: Prisma.TransactionClient,
    ctx: PersistContext,
    handle: string,
    role: "TOP" | "JUNGLE" | "MID" | "BOTTOM" | "SUPPORT",
    teamId: string,
  ): Promise<string> {
    const normalizedHandle = normalizeName(handle);
    const row = await tx.player.upsert({
      where: { workspaceId_normalizedHandle: { workspaceId: ctx.workspaceId, normalizedHandle } },
      create: { workspaceId: ctx.workspaceId, handle, normalizedHandle, primaryRole: role, currentTeamId: teamId, isDemo: ctx.isDemo },
      // Imports are processed in chronological order per batch, so the latest team/role wins.
      update: { currentTeamId: teamId, primaryRole: role, ...(ctx.isDemo ? {} : { isDemo: false }) },
      select: { id: true },
    });
    return row.id;
  }
}
