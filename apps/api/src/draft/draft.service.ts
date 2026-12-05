import { Inject, Injectable } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@nexus/database";
import { type DraftComparison, compareDrafts, parseSeries, serializeSeries, snapshotGame } from "@nexus/draft-engine";
import type { DraftScenarioDto, SaveDraftScenarioRequest } from "@nexus/shared";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { AppError, NotFoundError } from "../common/errors/app-error";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import type { WorkspaceScope } from "../workspaces/workspace-scope";

const SCENARIO_NOT_FOUND = () => new NotFoundError("DRAFT_SCENARIO_NOT_FOUND", "Draft scenario not found");

export class InvalidDraftError extends AppError {
  constructor(public readonly engineCode: string, message: string) {
    super(422, "INVALID_DRAFT", `${engineCode}: ${message}`);
  }
}

/**
 * Draft scenarios. Every saved document is replayed through the rules engine (parseSeries) and stored in
 * its canonical serialised form, so the database never contains an illegal draft.
 */
@Injectable()
export class DraftService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async list(scope: WorkspaceScope): Promise<DraftScenarioDto[]> {
    scope.require("VIEWER");
    const rows = await this.prisma.draftScenario.findMany({ where: { workspaceId: scope.workspaceId }, orderBy: { updatedAt: "desc" }, take: 200 });
    return rows.map(toDto);
  }

  async get(scope: WorkspaceScope, id: string): Promise<DraftScenarioDto> {
    scope.require("VIEWER");
    return toDto(await this.find(scope, id));
  }

  async create(scope: WorkspaceScope, input: SaveDraftScenarioRequest, meta: RequestMeta): Promise<DraftScenarioDto> {
    scope.require("COACH");
    const state = this.validated(input.state);
    const row = await this.prisma.draftScenario.create({
      data: { workspaceId: scope.workspaceId, name: input.name, notes: input.notes ?? null, state, createdById: scope.userId },
    });
    await this.auditSave(scope, row.id, input.name, meta);
    return toDto(row);
  }

  async update(scope: WorkspaceScope, id: string, input: SaveDraftScenarioRequest, meta: RequestMeta): Promise<DraftScenarioDto> {
    scope.require("COACH");
    await this.find(scope, id);
    const state = this.validated(input.state);
    const row = await this.prisma.draftScenario.update({ where: { id }, data: { name: input.name, notes: input.notes ?? null, state } });
    await this.auditSave(scope, id, input.name, meta);
    return toDto(row);
  }

  async remove(scope: WorkspaceScope, id: string, meta: RequestMeta): Promise<void> {
    scope.require("COACH");
    await this.find(scope, id);
    await this.prisma.draftScenario.delete({ where: { id } });
    await this.audit.record(
      AuditAction.DraftScenarioDeleted,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "draft_scenario", entityId: id },
      meta,
    );
  }

  /** Compares the current (or given) game of two scenarios. */
  async compare(scope: WorkspaceScope, a: { id: string; game?: number }, b: { id: string; game?: number }): Promise<DraftComparison> {
    scope.require("VIEWER");
    const [ra, rb] = await Promise.all([this.find(scope, a.id), this.find(scope, b.id)]);
    const sa = parseSeries(ra.state);
    const sb = parseSeries(rb.state);
    if (!sa.ok || !sb.ok) throw new InvalidDraftError("CORRUPT_SCENARIO", "A stored scenario no longer validates");
    const snapA = snapshotGame(sa.value, ra.name, a.game);
    const snapB = snapshotGame(sb.value, rb.name, b.game);
    if (!snapA || !snapB) throw new AppError(422, "NO_GAME_TO_COMPARE", "Both scenarios need at least one started game");
    return compareDrafts(snapA, snapB);
  }

  /** Loads a scenario's series for other modules (e.g. the AI coach). */
  async loadSeries(scope: WorkspaceScope, id: string) {
    const row = await this.find(scope, id);
    const parsed = parseSeries(row.state);
    if (!parsed.ok) throw new InvalidDraftError(parsed.error.code, parsed.error.message);
    return { name: row.name, series: parsed.value };
  }

  /** Replays the client's document through the engine and returns the engine's canonical form for storage. */
  private validated(input: unknown): Prisma.InputJsonValue {
    const parsed = parseSeries(input);
    if (!parsed.ok) throw new InvalidDraftError(parsed.error.code, parsed.error.message);
    return serializeSeries(parsed.value);
  }

  private async find(scope: WorkspaceScope, id: string) {
    const row = await this.prisma.draftScenario.findFirst({ where: { id, workspaceId: scope.workspaceId } });
    if (!row) throw SCENARIO_NOT_FOUND();
    return row;
  }

  private auditSave(scope: WorkspaceScope, id: string, name: string, meta: RequestMeta) {
    return this.audit.record(
      AuditAction.DraftScenarioSaved,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "draft_scenario", entityId: id, metadata: { name } },
      meta,
    );
  }
}

function toDto(r: { id: string; name: string; notes: string | null; state: unknown; createdAt: Date; updatedAt: Date }): DraftScenarioDto {
  return { id: r.id, name: r.name, notes: r.notes, state: r.state, createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString() };
}
