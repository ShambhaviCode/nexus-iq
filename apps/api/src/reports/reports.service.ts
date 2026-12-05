import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@nexus/database";
import { type CreateReportRequest, type MetricResult, type ReportContent, type ReportDto, reportContentSchema } from "@nexus/shared";
import { AnalyticsService } from "../analytics/analytics.service";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { AppError, NotFoundError } from "../common/errors/app-error";
import { toJsonDocument } from "../common/json";
import { CompetitiveService } from "../competitive/competitive.service";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import { AiNotConfiguredError, IntelligenceService } from "../intelligence/intelligence.service";
import type { WorkspaceScope } from "../workspaces/workspace-scope";

const REPORT_NOT_FOUND = () => new NotFoundError("REPORT_NOT_FOUND", "Report not found");

/** Section titles by metric-id prefix (prefix = text before the first "."). Unknown prefixes get their own section. */
const SECTION_TITLES: Record<string, string> = {
  results: "Results",
  objectives: "Objective control",
  economy: "Gold & economy",
  tempo: "Tempo",
  macro: "Macro",
  draft: "Draft",
  player: "Players",
};

function groupMetrics(metrics: MetricResult[]): { title: string; metrics: MetricResult[] }[] {
  const groups = new Map<string, MetricResult[]>();
  for (const m of metrics) {
    const prefix = m.metricId.split(".")[0] ?? "other";
    const title = SECTION_TITLES[prefix] ?? prefix.charAt(0).toUpperCase() + prefix.slice(1);
    groups.set(title, [...(groups.get(title) ?? []), m]);
  }
  return [...groups.entries()].map(([title, ms]) => ({ title, metrics: ms }));
}

/**
 * Scouting reports: a versioned document built from deterministic analytics. The optional AI summary
 * goes through the same evidence-grounded pipeline as the AI coach; if AI is unavailable the report is
 * still produced and says so.
 */
@Injectable()
export class ReportsService {
  private readonly logger = new Logger(ReportsService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly analytics: AnalyticsService,
    private readonly competitive: CompetitiveService,
    private readonly intelligence: IntelligenceService,
    private readonly audit: AuditService,
  ) {}

  async create(scope: WorkspaceScope, req: CreateReportRequest, meta: RequestMeta): Promise<ReportDto> {
    scope.require("COACH");
    const team = await this.competitive.assertTeam(scope, req.teamId);
    const window = { patches: req.patches, lastN: req.lastN };
    const [scouting, macro] = await Promise.all([this.analytics.scouting(scope, team.id, window), this.analytics.macro(scope, team.id, window)]);

    const sourceMatchIds = [...new Set(scouting.metrics.flatMap((m) => m.sourceMatchIds))];
    const demoCount = await this.prisma.match.count({ where: { workspaceId: scope.workspaceId, id: { in: sourceMatchIds }, isDemo: true } });

    let aiSummary: ReportContent["aiSummary"] = null;
    let aiStatus: ReportContent["aiStatus"] = "NOT_REQUESTED";
    if (req.includeAiSummary) {
      try {
        const q = await this.intelligence.ask(
          scope,
          {
            question: `Write an executive scouting summary of ${team.name}: their main strengths, exploitable weaknesses, and concrete ways to play and draft against them.`,
            teamId: team.id,
          },
          meta,
        );
        aiSummary = q.answer;
        aiStatus = q.answer ? "INCLUDED" : "FAILED";
      } catch (err) {
        if (err instanceof AiNotConfiguredError) aiStatus = "NOT_CONFIGURED";
        else if (err instanceof AppError) {
          this.logger.warn({ code: err.code }, "AI summary failed; report generated without it");
          aiStatus = "FAILED";
        } else throw err;
      }
    }

    const content: ReportContent = {
      schemaVersion: "nexus.report/v1",
      team,
      window: scouting.window,
      containsDemoData: demoCount > 0,
      generatedAt: new Date().toISOString(),
      aiSummary,
      aiStatus,
      sourceMatchIds,
      sections: [
        ...groupMetrics(scouting.metrics).map((g, i) => ({ id: `metrics-${i}`, title: g.title, kind: "metrics" as const, body: null, metrics: g.metrics })),
        {
          id: "macro",
          title: "Macro profile",
          kind: "macro",
          body: macro.phases.map((p) => `${p.phase[0]?.toUpperCase()}${p.phase.slice(1)} game: ${p.definition}`).join("\n"),
          metrics: [...macro.metrics, ...macro.phases.flatMap((p) => p.metrics)],
          data: { goldDiffCurve: macro.goldDiffCurve, objectiveTimings: macro.objectiveTimings },
        },
        { id: "players", title: "Players", kind: "players", body: null, metrics: [], data: scouting.players },
        { id: "draft", title: "Draft tendencies", kind: "draft", body: null, metrics: [], data: { champions: scouting.champions, ...scouting.draft } },
        { id: "matches", title: "Recent matches", kind: "matches", body: null, metrics: [], data: scouting.recentMatches },
      ],
    };

    const title = req.title ?? `Scouting report — ${team.name}`;
    const row = await this.prisma.report.create({
      data: { workspaceId: scope.workspaceId, teamId: team.id, title, kind: "SCOUTING", content: toJsonDocument(content), createdById: scope.userId },
    });
    await this.audit.record(
      AuditAction.ReportGenerated,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "report", entityId: row.id, metadata: { teamId: team.id, aiStatus } },
      meta,
    );
    return { id: row.id, title: row.title, kind: row.kind, teamId: row.teamId, createdAt: row.createdAt.toISOString(), content };
  }

  async list(scope: WorkspaceScope) {
    scope.require("VIEWER");
    const rows = await this.prisma.report.findMany({
      where: { workspaceId: scope.workspaceId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { team: { select: { name: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      kind: r.kind,
      teamId: r.teamId,
      teamName: r.team?.name ?? null,
      createdAt: r.createdAt.toISOString(),
      containsDemoData: parseContent(r.content)?.containsDemoData ?? false,
    }));
  }

  async get(scope: WorkspaceScope, id: string): Promise<ReportDto> {
    scope.require("VIEWER");
    const r = await this.prisma.report.findFirst({ where: { id, workspaceId: scope.workspaceId } });
    if (!r) throw REPORT_NOT_FOUND();
    const content = parseContent(r.content);
    if (!content) throw new AppError(500, "REPORT_CORRUPT", "Stored report does not match the report schema");
    return { id: r.id, title: r.title, kind: r.kind, teamId: r.teamId, createdAt: r.createdAt.toISOString(), content };
  }

  async remove(scope: WorkspaceScope, id: string, meta: RequestMeta): Promise<void> {
    scope.require("COACH");
    const { count } = await this.prisma.report.deleteMany({ where: { id, workspaceId: scope.workspaceId } });
    if (count === 0) throw REPORT_NOT_FOUND();
    await this.audit.record(
      AuditAction.ReportDeleted,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "report", entityId: id },
      meta,
    );
  }
}

function parseContent(value: Prisma.JsonValue): ReportContent | null {
  const parsed = reportContentSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
