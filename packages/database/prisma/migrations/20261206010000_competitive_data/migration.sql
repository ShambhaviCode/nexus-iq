-- CreateEnum
CREATE TYPE "Side" AS ENUM ('BLUE', 'RED');

-- CreateEnum
CREATE TYPE "PlayerRole" AS ENUM ('TOP', 'JUNGLE', 'MID', 'BOTTOM', 'SUPPORT');

-- CreateEnum
CREATE TYPE "SeriesFormat" AS ENUM ('BO1', 'BO3', 'BO5');

-- CreateEnum
CREATE TYPE "DraftActionType" AS ENUM ('BAN', 'PICK');

-- CreateEnum
CREATE TYPE "MatchEventType" AS ENUM ('KILL', 'TOWER', 'INHIBITOR', 'DRAGON', 'ELDER', 'HERALD', 'VOID_GRUBS', 'BARON');

-- CreateEnum
CREATE TYPE "ImportStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'COMPLETED_WITH_ERRORS', 'FAILED');

-- CreateEnum
CREATE TYPE "IssueSeverity" AS ENUM ('ERROR', 'WARNING', 'INFO');

-- CreateEnum
CREATE TYPE "IntelligenceStatus" AS ENUM ('SUCCEEDED', 'FAILED');

-- CreateEnum
CREATE TYPE "ReportStatus" AS ENUM ('READY', 'ARCHIVED');

-- CreateTable
CREATE TABLE "teams" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "normalized_name" VARCHAR(120) NOT NULL,
    "short_name" VARCHAR(12),
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "teams_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "players" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "handle" VARCHAR(60) NOT NULL,
    "normalized_handle" VARCHAR(60) NOT NULL,
    "primary_role" "PlayerRole" NOT NULL,
    "current_team_id" UUID,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "players_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tournaments" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "normalized_name" VARCHAR(160) NOT NULL,
    "season" VARCHAR(40) NOT NULL DEFAULT '',
    "region" VARCHAR(40),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tournaments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "series" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "tournament_id" UUID,
    "format" "SeriesFormat" NOT NULL,
    "source_provider" VARCHAR(40) NOT NULL,
    "source_external_id" VARCHAR(120) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "series_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "matches" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "tournament_id" UUID NOT NULL,
    "series_id" UUID,
    "game_number" INTEGER,
    "patch" VARCHAR(16) NOT NULL,
    "played_at" TIMESTAMPTZ(3) NOT NULL,
    "duration_seconds" INTEGER NOT NULL,
    "blue_team_id" UUID NOT NULL,
    "red_team_id" UUID NOT NULL,
    "winner_team_id" UUID NOT NULL,
    "import_batch_id" UUID NOT NULL,
    "source_provider" VARCHAR(40) NOT NULL,
    "source_external_id" VARCHAR(120) NOT NULL,
    "content_hash" VARCHAR(64) NOT NULL,
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "has_draft" BOOLEAN NOT NULL,
    "has_gold_timeline" BOOLEAN NOT NULL,
    "has_events" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "matches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_team_stats" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "side" "Side" NOT NULL,
    "won" BOOLEAN NOT NULL,
    "kills" INTEGER,
    "deaths" INTEGER,
    "towers" INTEGER,
    "inhibitors" INTEGER,
    "dragons" INTEGER,
    "heralds" INTEGER,
    "void_grubs" INTEGER,
    "barons" INTEGER,
    "elders" INTEGER,
    "first_blood" BOOLEAN,
    "first_tower" BOOLEAN,
    "first_dragon" BOOLEAN,
    "first_herald" BOOLEAN,
    "first_baron" BOOLEAN,
    "gold_at_10" INTEGER,
    "gold_at_15" INTEGER,
    "gold_at_20" INTEGER,
    "total_gold" INTEGER,
    "bans" VARCHAR(40)[],

    CONSTRAINT "match_team_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_participants" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "player_id" UUID NOT NULL,
    "side" "Side" NOT NULL,
    "role" "PlayerRole" NOT NULL,
    "champion" VARCHAR(40) NOT NULL,
    "won" BOOLEAN NOT NULL,
    "kills" INTEGER NOT NULL,
    "deaths" INTEGER NOT NULL,
    "assists" INTEGER NOT NULL,
    "cs" INTEGER,
    "gold" INTEGER,
    "damage_to_champions" INTEGER,
    "vision_score" INTEGER,
    "cs_at_10" INTEGER,
    "gold_at_10" INTEGER,

    CONSTRAINT "match_participants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_draft_actions" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "side" "Side" NOT NULL,
    "action" "DraftActionType" NOT NULL,
    "champion" VARCHAR(40) NOT NULL,

    CONSTRAINT "match_draft_actions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_events" (
    "id" UUID NOT NULL,
    "match_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID NOT NULL,
    "side" "Side" NOT NULL,
    "type" "MatchEventType" NOT NULL,
    "timestamp_seconds" INTEGER NOT NULL,
    "subtype" VARCHAR(40),
    "count" INTEGER,

    CONSTRAINT "match_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gold_frames" (
    "match_id" UUID NOT NULL,
    "minute" INTEGER NOT NULL,
    "workspace_id" UUID NOT NULL,
    "blue_gold" INTEGER NOT NULL,
    "red_gold" INTEGER NOT NULL,

    CONSTRAINT "gold_frames_pkey" PRIMARY KEY ("match_id","minute")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "provider" VARCHAR(40) NOT NULL,
    "format" VARCHAR(16) NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "checksum_sha256" VARCHAR(64) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "status" "ImportStatus" NOT NULL DEFAULT 'PENDING',
    "is_demo" BOOLEAN NOT NULL DEFAULT false,
    "matches_created" INTEGER NOT NULL DEFAULT 0,
    "matches_updated" INTEGER NOT NULL DEFAULT 0,
    "matches_skipped" INTEGER NOT NULL DEFAULT 0,
    "matches_failed" INTEGER NOT NULL DEFAULT 0,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error_message" VARCHAR(1000),
    "summary" JSONB,
    "created_by_id" UUID,
    "started_at" TIMESTAMPTZ(3),
    "finished_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_payloads" (
    "import_batch_id" UUID NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "import_payloads_pkey" PRIMARY KEY ("import_batch_id")
);

-- CreateTable
CREATE TABLE "data_quality_issues" (
    "id" UUID NOT NULL,
    "import_batch_id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "severity" "IssueSeverity" NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "message" VARCHAR(1000) NOT NULL,
    "path" VARCHAR(255) NOT NULL,
    "match_external_id" VARCHAR(120),

    CONSTRAINT "data_quality_issues_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "draft_scenarios" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "notes" VARCHAR(4000),
    "state" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "draft_scenarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intelligence_queries" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "user_id" UUID,
    "question" VARCHAR(2000) NOT NULL,
    "context" JSONB,
    "status" "IntelligenceStatus" NOT NULL,
    "prompt_id" VARCHAR(60) NOT NULL,
    "prompt_version" INTEGER NOT NULL,
    "prompt_hash" VARCHAR(64) NOT NULL,
    "model" VARCHAR(80) NOT NULL,
    "tool_calls" JSONB NOT NULL,
    "evidence" JSONB NOT NULL,
    "answer" JSONB,
    "confidence" VARCHAR(10),
    "error_code" VARCHAR(60),
    "input_tokens" INTEGER,
    "output_tokens" INTEGER,
    "latency_ms" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intelligence_queries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reports" (
    "id" UUID NOT NULL,
    "workspace_id" UUID NOT NULL,
    "team_id" UUID,
    "title" VARCHAR(200) NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "status" "ReportStatus" NOT NULL DEFAULT 'READY',
    "content" JSONB NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "teams_workspace_id_normalized_name_key" ON "teams"("workspace_id", "normalized_name");

-- CreateIndex
CREATE UNIQUE INDEX "teams_workspace_id_id_key" ON "teams"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "players_workspace_id_current_team_id_idx" ON "players"("workspace_id", "current_team_id");

-- CreateIndex
CREATE UNIQUE INDEX "players_workspace_id_normalized_handle_key" ON "players"("workspace_id", "normalized_handle");

-- CreateIndex
CREATE UNIQUE INDEX "players_workspace_id_id_key" ON "players"("workspace_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "tournaments_workspace_id_normalized_name_season_key" ON "tournaments"("workspace_id", "normalized_name", "season");

-- CreateIndex
CREATE UNIQUE INDEX "series_workspace_id_source_provider_source_external_id_key" ON "series"("workspace_id", "source_provider", "source_external_id");

-- CreateIndex
CREATE INDEX "matches_workspace_id_blue_team_id_played_at_idx" ON "matches"("workspace_id", "blue_team_id", "played_at");

-- CreateIndex
CREATE INDEX "matches_workspace_id_red_team_id_played_at_idx" ON "matches"("workspace_id", "red_team_id", "played_at");

-- CreateIndex
CREATE INDEX "matches_workspace_id_played_at_idx" ON "matches"("workspace_id", "played_at");

-- CreateIndex
CREATE INDEX "matches_workspace_id_patch_idx" ON "matches"("workspace_id", "patch");

-- CreateIndex
CREATE INDEX "matches_series_id_idx" ON "matches"("series_id");

-- CreateIndex
CREATE INDEX "matches_import_batch_id_idx" ON "matches"("import_batch_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_workspace_id_source_provider_source_external_id_key" ON "matches"("workspace_id", "source_provider", "source_external_id");

-- CreateIndex
CREATE UNIQUE INDEX "matches_workspace_id_id_key" ON "matches"("workspace_id", "id");

-- CreateIndex
CREATE INDEX "match_team_stats_workspace_id_team_id_idx" ON "match_team_stats"("workspace_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_team_stats_match_id_side_key" ON "match_team_stats"("match_id", "side");

-- CreateIndex
CREATE INDEX "match_participants_workspace_id_player_id_idx" ON "match_participants"("workspace_id", "player_id");

-- CreateIndex
CREATE INDEX "match_participants_workspace_id_champion_idx" ON "match_participants"("workspace_id", "champion");

-- CreateIndex
CREATE INDEX "match_participants_workspace_id_team_id_idx" ON "match_participants"("workspace_id", "team_id");

-- CreateIndex
CREATE UNIQUE INDEX "match_participants_match_id_side_role_key" ON "match_participants"("match_id", "side", "role");

-- CreateIndex
CREATE INDEX "match_draft_actions_workspace_id_team_id_action_idx" ON "match_draft_actions"("workspace_id", "team_id", "action");

-- CreateIndex
CREATE INDEX "match_draft_actions_workspace_id_champion_idx" ON "match_draft_actions"("workspace_id", "champion");

-- CreateIndex
CREATE UNIQUE INDEX "match_draft_actions_match_id_sequence_key" ON "match_draft_actions"("match_id", "sequence");

-- CreateIndex
CREATE INDEX "match_events_match_id_timestamp_seconds_idx" ON "match_events"("match_id", "timestamp_seconds");

-- CreateIndex
CREATE INDEX "match_events_workspace_id_type_idx" ON "match_events"("workspace_id", "type");

-- CreateIndex
CREATE INDEX "import_batches_workspace_id_created_at_idx" ON "import_batches"("workspace_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "import_batches_status_updated_at_idx" ON "import_batches"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "import_batches_workspace_id_checksum_sha256_key" ON "import_batches"("workspace_id", "checksum_sha256");

-- CreateIndex
CREATE INDEX "data_quality_issues_import_batch_id_severity_idx" ON "data_quality_issues"("import_batch_id", "severity");

-- CreateIndex
CREATE INDEX "draft_scenarios_workspace_id_updated_at_idx" ON "draft_scenarios"("workspace_id", "updated_at" DESC);

-- CreateIndex
CREATE INDEX "intelligence_queries_workspace_id_created_at_idx" ON "intelligence_queries"("workspace_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "reports_workspace_id_created_at_idx" ON "reports"("workspace_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "teams" ADD CONSTRAINT "teams_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "players" ADD CONSTRAINT "players_current_team_id_fkey" FOREIGN KEY ("current_team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tournaments" ADD CONSTRAINT "tournaments_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series" ADD CONSTRAINT "series_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "series" ADD CONSTRAINT "series_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_tournament_id_fkey" FOREIGN KEY ("tournament_id") REFERENCES "tournaments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_series_id_fkey" FOREIGN KEY ("series_id") REFERENCES "series"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_blue_team_id_fkey" FOREIGN KEY ("blue_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_red_team_id_fkey" FOREIGN KEY ("red_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_team_id_fkey" FOREIGN KEY ("winner_team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "matches" ADD CONSTRAINT "matches_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_team_stats" ADD CONSTRAINT "match_team_stats_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_team_stats" ADD CONSTRAINT "match_team_stats_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_team_stats" ADD CONSTRAINT "match_team_stats_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_player_id_fkey" FOREIGN KEY ("player_id") REFERENCES "players"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_draft_actions" ADD CONSTRAINT "match_draft_actions_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_draft_actions" ADD CONSTRAINT "match_draft_actions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_draft_actions" ADD CONSTRAINT "match_draft_actions_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gold_frames" ADD CONSTRAINT "gold_frames_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "matches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gold_frames" ADD CONSTRAINT "gold_frames_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_payloads" ADD CONSTRAINT "import_payloads_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_quality_issues" ADD CONSTRAINT "data_quality_issues_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "data_quality_issues" ADD CONSTRAINT "data_quality_issues_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_scenarios" ADD CONSTRAINT "draft_scenarios_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "draft_scenarios" ADD CONSTRAINT "draft_scenarios_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intelligence_queries" ADD CONSTRAINT "intelligence_queries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intelligence_queries" ADD CONSTRAINT "intelligence_queries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_team_id_fkey" FOREIGN KEY ("team_id") REFERENCES "teams"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reports" ADD CONSTRAINT "reports_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hand-written constraints: not expressible in the Prisma schema, and ignored by Prisma diff.
-- Tenant isolation at the database level: composite foreign keys guarantee that a row can only
-- reference teams, players and matches of its own workspace.
ALTER TABLE "players" ADD CONSTRAINT "players_current_team_tenant_fkey" FOREIGN KEY ("workspace_id", "current_team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_blue_team_tenant_fkey" FOREIGN KEY ("workspace_id", "blue_team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_red_team_tenant_fkey" FOREIGN KEY ("workspace_id", "red_team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_team_tenant_fkey" FOREIGN KEY ("workspace_id", "winner_team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "match_team_stats" ADD CONSTRAINT "match_team_stats_match_tenant_fkey" FOREIGN KEY ("workspace_id", "match_id") REFERENCES "matches"("workspace_id", "id") ON DELETE CASCADE;
ALTER TABLE "match_team_stats" ADD CONSTRAINT "match_team_stats_team_tenant_fkey" FOREIGN KEY ("workspace_id", "team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_match_tenant_fkey" FOREIGN KEY ("workspace_id", "match_id") REFERENCES "matches"("workspace_id", "id") ON DELETE CASCADE;
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_player_tenant_fkey" FOREIGN KEY ("workspace_id", "player_id") REFERENCES "players"("workspace_id", "id");
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_team_tenant_fkey" FOREIGN KEY ("workspace_id", "team_id") REFERENCES "teams"("workspace_id", "id");
ALTER TABLE "match_draft_actions" ADD CONSTRAINT "match_draft_actions_match_tenant_fkey" FOREIGN KEY ("workspace_id", "match_id") REFERENCES "matches"("workspace_id", "id") ON DELETE CASCADE;
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_match_tenant_fkey" FOREIGN KEY ("workspace_id", "match_id") REFERENCES "matches"("workspace_id", "id") ON DELETE CASCADE;
ALTER TABLE "gold_frames" ADD CONSTRAINT "gold_frames_match_tenant_fkey" FOREIGN KEY ("workspace_id", "match_id") REFERENCES "matches"("workspace_id", "id") ON DELETE CASCADE;

-- Integrity checks
ALTER TABLE "matches" ADD CONSTRAINT "matches_distinct_teams_chk" CHECK ("blue_team_id" <> "red_team_id");
ALTER TABLE "matches" ADD CONSTRAINT "matches_winner_is_participant_chk" CHECK ("winner_team_id" IN ("blue_team_id", "red_team_id"));
ALTER TABLE "matches" ADD CONSTRAINT "matches_duration_chk" CHECK ("duration_seconds" > 0 AND "duration_seconds" < 21600);
ALTER TABLE "matches" ADD CONSTRAINT "matches_game_number_chk" CHECK ("game_number" IS NULL OR "game_number" BETWEEN 1 AND 5);
ALTER TABLE "match_participants" ADD CONSTRAINT "match_participants_kda_chk" CHECK ("kills" >= 0 AND "deaths" >= 0 AND "assists" >= 0);
ALTER TABLE "match_draft_actions" ADD CONSTRAINT "match_draft_actions_sequence_chk" CHECK ("sequence" BETWEEN 1 AND 30);
ALTER TABLE "match_events" ADD CONSTRAINT "match_events_timestamp_chk" CHECK ("timestamp_seconds" >= 0);
ALTER TABLE "gold_frames" ADD CONSTRAINT "gold_frames_minute_chk" CHECK ("minute" >= 0 AND "blue_gold" >= 0 AND "red_gold" >= 0);
ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_counts_chk" CHECK ("matches_created" >= 0 AND "matches_updated" >= 0 AND "matches_skipped" >= 0 AND "matches_failed" >= 0);
