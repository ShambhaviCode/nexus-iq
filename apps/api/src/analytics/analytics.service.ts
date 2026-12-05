import { createHash } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type AnalysisWindowQuery,
  type MetricDefinition,
  type TeamComparison,
  type TeamMacroReport,
  type TeamScoutingReport,
  metricDefinitionSchema,
  teamComparisonSchema,
  teamMacroReportSchema,
  teamScoutingReportSchema,
} from "@nexus/shared";
import { z } from "zod";
import type { Redis } from "ioredis";
import { AnalyticsClient } from "../analytics-client/analytics.client";
import { AppError } from "../common/errors/app-error";
import { DataVersionService } from "../common/redis/data-version.service";
import { REDIS } from "../common/redis/redis.module";
import { toCanonicalMatch } from "../competitive/canonical.mapper";
import { CompetitiveRepository } from "../competitive/competitive.repository";
import { CompetitiveService } from "../competitive/competitive.service";
import type { WorkspaceScope } from "../workspaces/workspace-scope";

const CACHE_TTL_SECONDS = 3600;

export class NoMatchesInWindowError extends AppError {
  constructor() {
    super(422, "NO_MATCHES_IN_WINDOW", "No games for this team match the selected filters");
  }
}

/**
 * Deterministic analytics. All numbers come from the Python service; this layer only gathers the
 * tenant-scoped inputs and caches results keyed by the workspace data version (bumped on import).
 */
@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly repo: CompetitiveRepository,
    private readonly competitive: CompetitiveService,
    private readonly client: AnalyticsClient,
    private readonly dataVersion: DataVersionService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async scouting(scope: WorkspaceScope, teamId: string, window: AnalysisWindowQuery): Promise<TeamScoutingReport> {
    scope.require("VIEWER");
    await this.competitive.assertTeam(scope, teamId);
    return this.cached(scope, "scouting", { teamId, window }, teamScoutingReportSchema, async () => {
      const matches = await this.load(scope, [teamId], window);
      return this.client.teamScouting(teamId, matches);
    });
  }

  async macro(scope: WorkspaceScope, teamId: string, window: AnalysisWindowQuery): Promise<TeamMacroReport> {
    scope.require("VIEWER");
    await this.competitive.assertTeam(scope, teamId);
    return this.cached(scope, "macro", { teamId, window }, teamMacroReportSchema, async () => {
      const matches = await this.load(scope, [teamId], window);
      return this.client.teamMacro(teamId, matches);
    });
  }

  async compare(scope: WorkspaceScope, teamA: string, teamB: string, window: AnalysisWindowQuery): Promise<TeamComparison> {
    scope.require("VIEWER");
    if (teamA === teamB) throw new AppError(400, "SAME_TEAM", "Choose two different teams to compare");
    await Promise.all([this.competitive.assertTeam(scope, teamA), this.competitive.assertTeam(scope, teamB)]);
    return this.cached(scope, "compare", { teamA, teamB, window }, teamComparisonSchema, async () => {
      const matches = await this.load(scope, [teamA, teamB], { ...window, lastN: window.lastN ? window.lastN * 2 : undefined });
      return this.client.compare([teamA, teamB], matches);
    });
  }

  async catalog(): Promise<MetricDefinition[]> {
    const key = "nexus:analytics:catalog";
    const hit = await this.redis.get(key);
    const parsed = hit ? z.array(metricDefinitionSchema).safeParse(JSON.parse(hit)) : undefined;
    if (parsed?.success) return parsed.data;
    const defs = await this.client.catalog();
    await this.redis.set(key, JSON.stringify(defs), "EX", CACHE_TTL_SECONDS);
    return defs;
  }

  private async load(scope: WorkspaceScope, teamIds: string[], window: AnalysisWindowQuery) {
    const rows = await this.repo.matchesForAnalysis(scope, teamIds, window);
    if (rows.length === 0) throw new NoMatchesInWindowError();
    return rows.map(toCanonicalMatch);
  }

  /** Cached values are re-validated against the contract; anything that does not parse is recomputed. */
  private async cached<T>(scope: WorkspaceScope, kind: string, params: unknown, schema: z.ZodType<T>, compute: () => Promise<T>): Promise<T> {
    const version = await this.dataVersion.current(scope.workspaceId);
    const hash = createHash("sha256").update(JSON.stringify(params)).digest("hex").slice(0, 24);
    const key = `nexus:analytics:${scope.workspaceId}:${kind}:${version}:${hash}`;
    try {
      const hit = await this.redis.get(key);
      if (hit) {
        const parsed = schema.safeParse(JSON.parse(hit));
        if (parsed.success) return parsed.data;
      }
    } catch (err) {
      this.logger.warn({ err }, "Analytics cache read failed; computing");
    }
    const result = await compute();
    await this.redis.set(key, JSON.stringify(result), "EX", CACHE_TTL_SECONDS).catch((err: unknown) => this.logger.warn({ err }, "Analytics cache write failed"));
    return result;
  }
}
