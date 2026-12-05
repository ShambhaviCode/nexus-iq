import { Inject, Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import type { PrismaClient } from "@nexus/database";
import { type Job, Queue, UnrecoverableError, Worker } from "bullmq";
import { AnalyticsRejectedError } from "../analytics-client/analytics.client";
import { Redis } from "ioredis";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import { PRISMA } from "../infrastructure/prisma/prisma.provider";
import { IngestionRunner } from "./ingestion.runner";

export const INGESTION_QUEUE = "nexus-ingestion";
const ATTEMPTS = 3;
const STUCK_AFTER_MS = 10 * 60_000;

interface IngestionJob {
  batchId: string;
}

/**
 * BullMQ queue + (optionally in-process) worker. Job id = batch id, so a batch can never be queued twice
 * concurrently. Failed jobs retry with exponential backoff; on startup, batches left PENDING/PROCESSING
 * by a crashed process are re-enqueued.
 */
@Injectable()
export class IngestionQueue implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(IngestionQueue.name);
  private readonly connection: Redis;
  private readonly queue: Queue<IngestionJob>;
  private worker: Worker<IngestionJob> | undefined;
  private workerConnection: Redis | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly runner: IngestionRunner,
  ) {
    this.connection = new Redis(config.REDIS_URL, { maxRetriesPerRequest: null, connectionName: "nexus-ingestion" });
    this.queue = new Queue<IngestionJob>(INGESTION_QUEUE, { connection: this.connection });
  }

  async onModuleInit(): Promise<void> {
    if (!this.config.WORKER_ENABLED) return;
    this.startWorker();
    await this.recoverStuckBatches();
  }

  startWorker(): void {
    if (this.worker) return;
    this.worker = new Worker<IngestionJob>(
      INGESTION_QUEUE,
      async (job: Job<IngestionJob>) => {
        const finalAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        try {
          await this.runner.run(job.data.batchId, finalAttempt);
        } catch (err) {
          // Content the analytics service rejects will be rejected again: fail now instead of retrying.
          if (err instanceof AnalyticsRejectedError) {
            await this.runner.markFailed(job.data.batchId, "The file could not be parsed as the declared format");
            throw new UnrecoverableError(err.message);
          }
          throw err;
        }
      },
      { connection: (this.workerConnection = this.connection.duplicate()), concurrency: 1 },
    );
    this.worker.on("failed", (job, err) => this.logger.warn({ batchId: job?.data.batchId, err: err.message }, "Ingestion job attempt failed"));
    this.logger.log("Ingestion worker started");
  }

  async enqueue(batchId: string): Promise<void> {
    await this.queue.add(
      "ingest",
      { batchId },
      { jobId: batchId, attempts: ATTEMPTS, backoff: { type: "exponential", delay: 2000 }, removeOnComplete: true, removeOnFail: 100 },
    );
  }

  /** Re-enqueues batches abandoned by a crashed worker (no live job for them). */
  async recoverStuckBatches(): Promise<number> {
    const cutoff = new Date(Date.now() - STUCK_AFTER_MS);
    const stuck = await this.prisma.importBatch.findMany({
      where: { OR: [{ status: "PENDING" }, { status: "PROCESSING", updatedAt: { lt: cutoff } }] },
      select: { id: true },
      take: 100,
    });
    let requeued = 0;
    for (const { id } of stuck) {
      const existing = await this.queue.getJob(id);
      const state = existing ? await existing.getState() : undefined;
      if (state === "active" || state === "waiting" || state === "delayed") continue;
      if (existing) await existing.remove();
      await this.enqueue(id);
      requeued++;
    }
    if (requeued > 0) this.logger.warn({ requeued }, "Re-enqueued stuck import batches");
    return requeued;
  }

  /** Test helper: wait until the queue has no waiting/active/delayed jobs. */
  async drain(timeoutMs = 30_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const counts = await this.queue.getJobCounts("waiting", "active", "delayed");
      if ((counts["waiting"] ?? 0) + (counts["active"] ?? 0) + (counts["delayed"] ?? 0) === 0) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error("Ingestion queue did not drain in time");
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue.close();
    if (this.workerConnection && this.workerConnection.status !== "end") await this.workerConnection.quit();
    if (this.connection.status !== "end") await this.connection.quit();
  }
}
