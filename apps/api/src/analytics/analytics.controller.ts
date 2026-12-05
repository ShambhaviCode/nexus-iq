import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  type AnalysisWindowQuery,
  analysisWindowQuerySchema,
  metricDefinitionSchema,
  teamComparisonSchema,
  teamMacroReportSchema,
  teamScoutingReportSchema,
  uuidSchema,
} from "@nexus/shared";
import { Public } from "../auth/auth.decorators";
import { ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { AnalyticsService } from "./analytics.service";

const idParam = new ZodValidationPipe(uuidSchema);
const compareQuerySchema = analysisWindowQuerySchema.extend({ teamA: z.uuid(), teamB: z.uuid() });

@ApiTags("analytics")
@Controller("v1")
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get("analytics/metrics")
  @Public()
  @ApiZodOk(z.array(metricDefinitionSchema), "Definitions of every metric: inputs, method, missing-data behaviour")
  catalog() {
    return this.analytics.catalog();
  }

  @Get("workspaces/:workspaceId/teams/:teamId/scouting")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(analysisWindowQuerySchema)
  @ApiZodOk(teamScoutingReportSchema)
  scouting(
    @Scope() scope: WorkspaceScope,
    @Param("teamId", idParam) teamId: string,
    @Query(new ZodValidationPipe(analysisWindowQuerySchema)) q: AnalysisWindowQuery,
  ) {
    return this.analytics.scouting(scope, teamId, q);
  }

  @Get("workspaces/:workspaceId/teams/:teamId/macro")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(analysisWindowQuerySchema)
  @ApiZodOk(teamMacroReportSchema)
  macro(
    @Scope() scope: WorkspaceScope,
    @Param("teamId", idParam) teamId: string,
    @Query(new ZodValidationPipe(analysisWindowQuerySchema)) q: AnalysisWindowQuery,
  ) {
    return this.analytics.macro(scope, teamId, q);
  }

  @Get("workspaces/:workspaceId/compare")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(compareQuerySchema)
  @ApiZodOk(teamComparisonSchema)
  compare(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(compareQuerySchema)) q: z.infer<typeof compareQuerySchema>) {
    const { teamA, teamB, ...window } = q;
    return this.analytics.compare(scope, teamA, teamB, window);
  }
}
