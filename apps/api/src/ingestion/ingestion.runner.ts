import { Inject, Injectable, Logger } from "@nestjs/common";
import { Prisma, type PrismaClient } from "@nexus/database";
import type { CanonicalMatch } from "@nexus/shared";
import { AnalyticsClient } from "../analytics-client/analytics.client";
import { DataVersionService } from "../common/redis/data-version.service";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import { MatchPersister } from "./match-persister";

const MAX_STORED_ISSUES = 5000;
const SEVERITY = { error: "ERROR", warning: "WARNING", info: "INFO" } as const;

/**
 * Processes one import batch: normalise (Python) → persist each match in its own transaction →
 * record data-quality issues → finalise counts and status. Safe to re-run: completed batches are
 * no-ops and per-match persistence is idempotent.
 */
@Injectable()
export class IngestionRunner {
  private readonly logger = new Logger(IngestionRunner.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly analytics: AnalyticsClient,
    private readonly persister: MatchPersister,
    private readonly dataVersion: DataVersionService,
  ) {}

  /** @param finalAttempt when false, a failure leaves the batch retryable (PENDING) instead of FAILED. */
  async run(batchId: string, finalAttempt: boolean): Promise<void> {
    const batch = await this.prisma.importBatch.findUnique({ where: { id: batchId }, include: { payload: true } });
    if (!batch) {
      this.logger.warn({ batchId }, "Import batch no longer exists; dropping job");
      return;
    }
    if (batch.status === "COMPLETED" || batch.status === "COMPLETED_WITH_ERRORS") return;
    if (!batch.payload) {
      await this.fail(batchId, "Import payload is missing");
      return;
    }

    await this.prisma.importBatch.update({
      where: { id: batchId },
      data: { status: "PROCESSING", attempts: { increment: 1 }, startedAt: new Date(), errorMessage: null },
    });

    try {
      const format = batch.format === "csv" ? "csv" : "json";
      const normalized = await this.analytics.normalize(format, batch.payload.content);
      const isDemo = batch.isDemo || normalized.dataset?.demo === true;

      await this.prisma.dataQualityIssue.deleteMany({ where: { importBatchId: batchId } });
      if (normalized.issues.length > 0) {
        await this.prisma.dataQualityIssue.createMany({
          data: normalized.issues.slice(0, MAX_STORED_ISSUES).map((i) => ({
            importBatchId: batchId,
            workspaceId: batch.workspaceId,
            severity: SEVERITY[i.severity],
            code: i.code.slice(0, 60),
            message: i.message.slice(0, 1000),
            path: i.path.slice(0, 255),
            matchExternalId: i.matchExternalId?.slice(0, 120) ?? null,
          })),
        });
      }

      const counts = { CREATED: 0, UPDATED: 0, SKIPPED: 0, FAILED: 0 };
      const ordered: CanonicalMatch[] = [...normalized.matches].sort((a, b) => a.playedAt.localeCompare(b.playedAt));
      for (const match of ordered) {
        try {
          counts[await this.persister.persist({ workspaceId: batch.workspaceId, importBatchId: batchId, provider: batch.provider, isDemo }, match)]++;
        } catch (err) {
          counts.FAILED++;
          this.logger.error({ err, batchId, externalId: match.externalId }, "Failed to persist match");
          await this.prisma.dataQualityIssue.create({
            data: {
              importBatchId: batchId,
              workspaceId: batch.workspaceId,
              severity: "ERROR",
              code: "PERSIST_FAILED",
              message: err instanceof Prisma.PrismaClientKnownRequestError ? `Database rejected the match (${err.code})` : "Database rejected the match",
              path: "matches",
              matchExternalId: match.externalId,
            },
          });
        }
      }

      const errorIssues = normalized.issues.filter((i) => i.severity === "error").length;
      const hasErrors = errorIssues > 0 || counts.FAILED > 0;
      const nothingUsable = normalized.matches.length === 0 && hasErrors;
      await this.prisma.importBatch.update({
        where: { id: batchId },
        data: {
          status: nothingUsable ? "FAILED" : hasErrors ? "COMPLETED_WITH_ERRORS" : "COMPLETED",
          errorMessage: nothingUsable ? "No valid matches were found in the file; see the data-quality issues." : null,
          isDemo,
          matchesCreated: counts.CREATED,
          matchesUpdated: counts.UPDATED,
          matchesSkipped: counts.SKIPPED,
          matchesFailed: counts.FAILED + normalized.issues.filter((i) => i.severity === "error" && i.matchExternalId).length,
          finishedAt: new Date(),
          summary: {
            dataset: normalized.dataset ?? null,
            matchesInFile: normalized.matches.length,
            issues: normalized.issues.length,
          },
        },
      });
      if (counts.CREATED + counts.UPDATED > 0) await this.dataVersion.bump(batch.workspaceId);
      this.logger.log({ batchId, ...counts }, "Import batch processed");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Unknown error";
      if (finalAttempt) {
        await this.fail(batchId, message);
      } else {
        await this.prisma.importBatch.update({ where: { id: batchId }, data: { status: "PENDING", errorMessage: `Retrying: ${message}`.slice(0, 1000) } });
      }
      throw err;
    }
  }

  markFailed(batchId: string, message: string): Promise<void> {
    return this.fail(batchId, message);
  }

  private async fail(batchId: string, message: string): Promise<void> {
    await this.prisma.importBatch.update({
      where: { id: batchId },
      data: { status: "FAILED", errorMessage: message.slice(0, 1000), finishedAt: new Date() },
    });
  }
}
