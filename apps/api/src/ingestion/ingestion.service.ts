import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { Inject, Injectable } from "@nestjs/common";
import type { PrismaClient } from "@nexus/database";
import type { GridImportRequest, ImportBatchDto } from "@nexus/shared";
import { AnalyticsClient } from "../analytics-client/analytics.client";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { AppError, ConflictError, NotFoundError, ValidationFailedError } from "../common/errors/app-error";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { IngestionQueue } from "./ingestion.queue";
import type { ProviderStatus } from "./providers/match-data-provider";
import { DEMO_PROVIDER_ID, FILE_PROVIDER_ID, GRID_PROVIDER_ID, buildProviders } from "./providers/providers";

const BATCH_NOT_FOUND = () => new NotFoundError("IMPORT_NOT_FOUND", "Import batch not found");

export interface UploadedImport {
  fileName: string;
  content: Buffer;
}

type BatchRow = Awaited<ReturnType<PrismaClient["importBatch"]["findFirstOrThrow"]>> & {
  issueCounts?: { errors: number; warnings: number; info: number };
};

@Injectable()
export class IngestionService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly queue: IngestionQueue,
    private readonly audit: AuditService,
    private readonly analytics: AnalyticsClient,
  ) {}

  async providers() {
    const grid = await this.gridProviderStatus();
    return buildProviders(this.config, grid).map((p) => ({ id: p.id, name: p.name, description: p.description, ...p.status() }));
  }

  private async gridProviderStatus(): Promise<ProviderStatus> {
    try {
      const s = await this.analytics.gridStatus();
      return s.available
        ? { status: "AVAILABLE", reason: null }
        : { status: "NOT_CONFIGURED", reason: s.reason ?? "GRID data is not available on the analytics service." };
    } catch {
      return { status: "NOT_CONFIGURED", reason: "The analytics service could not be reached to check GRID data." };
    }
  }

  async gridStatus(scope: WorkspaceScope) {
    scope.require("VIEWER");
    return this.analytics.gridStatus();
  }

  /** Converts official GRID series (local licensed files, via analytics) and ingests them like any import. */
  async loadGrid(scope: WorkspaceScope, req: GridImportRequest, meta: RequestMeta): Promise<{ batch: ImportBatchDto; duplicate: boolean }> {
    scope.require("ANALYST");
    const status = await this.gridProviderStatus();
    if (status.status !== "AVAILABLE") throw new AppError(409, "GRID_DATA_UNAVAILABLE", status.reason ?? "GRID data is not available");
    const { dataset, matchCount } = await this.analytics.gridDataset({ team: req.team, event: req.event, limit: req.limit });
    if (matchCount === 0) throw new AppError(404, "GRID_NO_MATCHES", "No finished, valid GRID games matched that team or event");
    if (Buffer.byteLength(dataset) > this.config.IMPORT_MAX_BYTES) {
      throw new AppError(413, "IMPORT_TOO_LARGE", "Too many games in one import; lower the limit");
    }
    const label = (req.team ?? req.event ?? "grid").replace(/[^A-Za-z0-9 _-]/g, "").trim().slice(0, 60) || "grid";
    return this.createBatch(scope, { provider: GRID_PROVIDER_ID, format: "json", fileName: `GRID - ${label}.json`, content: dataset, isDemo: false }, meta);
  }

  async upload(scope: WorkspaceScope, file: UploadedImport, meta: RequestMeta): Promise<{ batch: ImportBatchDto; duplicate: boolean }> {
    scope.require("ANALYST");
    const format = this.detectFormat(file.fileName);
    if (file.content.length === 0) throw new ValidationFailedError([{ path: "file", message: "File is empty" }]);
    if (file.content.length > this.config.IMPORT_MAX_BYTES) {
      throw new AppError(413, "IMPORT_TOO_LARGE", `Files are limited to ${Math.floor(this.config.IMPORT_MAX_BYTES / 1024 / 1024)} MB`);
    }
    const text = file.content.toString("utf8");
    if (text.includes("�")) throw new ValidationFailedError([{ path: "file", message: "File must be UTF-8 encoded" }]);
    return this.createBatch(scope, { provider: FILE_PROVIDER_ID, format, fileName: file.fileName.slice(0, 255), content: text, isDemo: false }, meta);
  }

  async loadDemo(scope: WorkspaceScope, meta: RequestMeta): Promise<{ batch: ImportBatchDto; duplicate: boolean }> {
    scope.require("ANALYST");
    const demo = buildProviders(this.config).find((p) => p.id === DEMO_PROVIDER_ID);
    const status = demo?.status();
    if (!this.config.DEMO_DATASET_PATH || status?.status !== "AVAILABLE") {
      throw new AppError(409, "DEMO_DATASET_UNAVAILABLE", status?.reason ?? "Demo dataset is not configured");
    }
    const content = await readFile(this.config.DEMO_DATASET_PATH, "utf8");
    return this.createBatch(scope, { provider: DEMO_PROVIDER_ID, format: "json", fileName: "nexus-demo-dataset.json", content, isDemo: true }, meta);
  }

  async list(scope: WorkspaceScope, page: number, pageSize: number) {
    scope.require("VIEWER");
    const where = { workspaceId: scope.workspaceId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.importBatch.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * pageSize, take: pageSize }),
      this.prisma.importBatch.count({ where }),
    ]);
    const counts = await this.issueCounts(rows.map((r) => r.id));
    return { items: rows.map((r) => this.toDto({ ...r, issueCounts: counts.get(r.id) })), total, page, pageSize };
  }

  async get(scope: WorkspaceScope, batchId: string): Promise<ImportBatchDto> {
    scope.require("VIEWER");
    const row = await this.prisma.importBatch.findFirst({ where: { id: batchId, workspaceId: scope.workspaceId } });
    if (!row) throw BATCH_NOT_FOUND();
    return this.toDto({ ...row, issueCounts: (await this.issueCounts([row.id])).get(row.id) });
  }

  async issues(scope: WorkspaceScope, batchId: string, page: number, pageSize: number) {
    scope.require("VIEWER");
    await this.get(scope, batchId);
    const where = { workspaceId: scope.workspaceId, importBatchId: batchId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.dataQualityIssue.findMany({
        where,
        orderBy: [{ severity: "asc" }, { matchExternalId: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.dataQualityIssue.count({ where }),
    ]);
    return {
      items: items.map((i) => ({ id: i.id, severity: i.severity, code: i.code, message: i.message, path: i.path, matchExternalId: i.matchExternalId })),
      total,
      page,
      pageSize,
    };
  }

  /** Manual recovery for FAILED batches (automatic retries are exhausted). */
  async retry(scope: WorkspaceScope, batchId: string, meta: RequestMeta): Promise<ImportBatchDto> {
    scope.require("ANALYST");
    const row = await this.prisma.importBatch.findFirst({ where: { id: batchId, workspaceId: scope.workspaceId } });
    if (!row) throw BATCH_NOT_FOUND();
    if (row.status !== "FAILED") throw new ConflictError("IMPORT_NOT_RETRYABLE", "Only failed imports can be retried");
    await this.prisma.importBatch.update({ where: { id: batchId }, data: { status: "PENDING", errorMessage: null, finishedAt: null } });
    await this.queue.enqueue(batchId);
    await this.audit.record(
      AuditAction.ImportRetried,
      { workspaceId: scope.workspaceId, organizationId: scope.organizationId, actorUserId: scope.userId, entityType: "import_batch", entityId: batchId },
      meta,
    );
    return this.get(scope, batchId);
  }

  private async createBatch(
    scope: WorkspaceScope,
    input: { provider: string; format: "json" | "csv"; fileName: string; content: string; isDemo: boolean },
    meta: RequestMeta,
  ): Promise<{ batch: ImportBatchDto; duplicate: boolean }> {
    const checksum = createHash("sha256").update(input.content).digest("hex");
    const existing = await this.prisma.importBatch.findUnique({
      where: { workspaceId_checksumSha256: { workspaceId: scope.workspaceId, checksumSha256: checksum } },
    });
    if (existing) {
      // File-level idempotency: identical content was already imported (or is in progress).
      return { batch: { ...(await this.get(scope, existing.id)), duplicateOf: existing.id }, duplicate: true };
    }
    const batch = await this.prisma.importBatch.create({
      data: {
        workspaceId: scope.workspaceId,
        provider: input.provider,
        format: input.format,
        fileName: input.fileName,
        checksumSha256: checksum,
        sizeBytes: Buffer.byteLength(input.content),
        isDemo: input.isDemo,
        createdById: scope.userId,
        payload: { create: { content: input.content } },
      },
    });
    await this.queue.enqueue(batch.id);
    await this.audit.record(
      AuditAction.ImportCreated,
      {
        workspaceId: scope.workspaceId,
        organizationId: scope.organizationId,
        actorUserId: scope.userId,
        entityType: "import_batch",
        entityId: batch.id,
        metadata: { fileName: input.fileName, format: input.format, provider: input.provider, sizeBytes: batch.sizeBytes },
      },
      meta,
    );
    return { batch: this.toDto({ ...batch, issueCounts: { errors: 0, warnings: 0, info: 0 } }), duplicate: false };
  }

  private detectFormat(fileName: string): "json" | "csv" {
    const lower = fileName.toLowerCase();
    if (lower.endsWith(".json")) return "json";
    if (lower.endsWith(".csv")) return "csv";
    throw new ValidationFailedError([{ path: "file", message: "Only .json (nexus.match-dataset/v1) and .csv (nexus.match-rows/v1) files are supported" }]);
  }

  private async issueCounts(batchIds: string[]): Promise<Map<string, { errors: number; warnings: number; info: number }>> {
    const result = new Map<string, { errors: number; warnings: number; info: number }>();
    if (batchIds.length === 0) return result;
    const rows = await this.prisma.dataQualityIssue.groupBy({
      by: ["importBatchId", "severity"],
      where: { importBatchId: { in: batchIds } },
      _count: { _all: true },
    });
    for (const r of rows) {
      const c = result.get(r.importBatchId) ?? { errors: 0, warnings: 0, info: 0 };
      if (r.severity === "ERROR") c.errors = r._count._all;
      else if (r.severity === "WARNING") c.warnings = r._count._all;
      else c.info = r._count._all;
      result.set(r.importBatchId, c);
    }
    return result;
  }

  private toDto(r: BatchRow): ImportBatchDto {
    return {
      id: r.id,
      provider: r.provider,
      format: r.format,
      fileName: r.fileName,
      sizeBytes: r.sizeBytes,
      status: r.status,
      isDemo: r.isDemo,
      matchesCreated: r.matchesCreated,
      matchesUpdated: r.matchesUpdated,
      matchesSkipped: r.matchesSkipped,
      matchesFailed: r.matchesFailed,
      attempts: r.attempts,
      errorMessage: r.errorMessage,
      issueCounts: r.issueCounts ?? { errors: 0, warnings: 0, info: 0 },
      createdAt: r.createdAt.toISOString(),
      startedAt: r.startedAt?.toISOString() ?? null,
      finishedAt: r.finishedAt?.toISOString() ?? null,
    };
  }
}
