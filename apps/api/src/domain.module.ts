import { Module } from "@nestjs/common";
import { AnalyticsClient } from "./analytics-client/analytics.client";
import { AnalyticsController } from "./analytics/analytics.controller";
import { AnalyticsService } from "./analytics/analytics.service";
import { AuditModule } from "./audit/audit.module";
import { DataVersionService } from "./common/redis/data-version.service";
import { CompetitiveController } from "./competitive/competitive.controller";
import { CompetitiveRepository } from "./competitive/competitive.repository";
import { CompetitiveService } from "./competitive/competitive.service";
import { DraftController } from "./draft/draft.controller";
import { DraftService } from "./draft/draft.service";
import { IngestionController } from "./ingestion/ingestion.controller";
import { IngestionQueue } from "./ingestion/ingestion.queue";
import { IngestionRunner } from "./ingestion/ingestion.runner";
import { IngestionService } from "./ingestion/ingestion.service";
import { MatchPersister } from "./ingestion/match-persister";
import { IntelligenceController } from "./intelligence/intelligence.controller";
import { IntelligenceService } from "./intelligence/intelligence.service";
import { AnthropicLlmClientFactory } from "./intelligence/llm/anthropic.client";
import { LlmClientFactory } from "./intelligence/llm/llm-client";
import { ToolExecutor } from "./intelligence/tools";
import { ReportsController } from "./reports/reports.controller";
import { ReportsService } from "./reports/reports.service";
import { WorkspacesModule } from "./workspaces/workspaces.module";

/**
 * Product modules (competitive data, ingestion, analytics, draft, intelligence, reports).
 * Requires the Prisma persistence module (PRISMA provider) to be registered globally.
 */
@Module({
  imports: [AuditModule, WorkspacesModule],
  controllers: [CompetitiveController, IngestionController, AnalyticsController, DraftController, IntelligenceController, ReportsController],
  providers: [
    AnalyticsClient,
    DataVersionService,
    CompetitiveRepository,
    CompetitiveService,
    MatchPersister,
    IngestionRunner,
    IngestionQueue,
    IngestionService,
    AnalyticsService,
    DraftService,
    ToolExecutor,
    IntelligenceService,
    { provide: LlmClientFactory, useClass: AnthropicLlmClientFactory },
    ReportsService,
  ],
  exports: [IngestionQueue, IngestionRunner],
})
export class DomainModule {}
