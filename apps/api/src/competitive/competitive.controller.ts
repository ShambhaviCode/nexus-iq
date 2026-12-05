import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  type MatchFilterQuery,
  matchDetailSchema,
  matchFilterQuerySchema,
  matchListItemSchema,
  paginatedSchema,
  playerDetailSchema,
  playerSummarySchema,
  teamDetailSchema,
  teamSummarySchema,
  uuidSchema,
  workspaceOverviewSchema,
} from "@nexus/shared";
import { ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { CompetitiveService } from "./competitive.service";

const idParam = new ZodValidationPipe(uuidSchema);
const teamFilterSchema = z.object({ teamId: z.uuid().optional() });

@ApiTags("competitive data")
@Controller("v1/workspaces/:workspaceId")
@UseGuards(WorkspaceAccessGuard)
@RequireWorkspaceRole("VIEWER")
export class CompetitiveController {
  constructor(private readonly data: CompetitiveService) {}

  @Get("overview")
  @ApiZodOk(workspaceOverviewSchema)
  overview(@Scope() scope: WorkspaceScope) {
    return this.data.overview(scope);
  }

  @Get("teams")
  @ApiZodOk(z.array(teamSummarySchema))
  teams(@Scope() scope: WorkspaceScope) {
    return this.data.teams(scope);
  }

  @Get("teams/:teamId")
  @ApiZodOk(teamDetailSchema)
  team(@Scope() scope: WorkspaceScope, @Param("teamId", idParam) teamId: string) {
    return this.data.team(scope, teamId);
  }

  @Get("players")
  @ApiZodQuery(teamFilterSchema)
  @ApiZodOk(z.array(playerSummarySchema))
  players(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(teamFilterSchema)) q: z.infer<typeof teamFilterSchema>) {
    return this.data.players(scope, q.teamId);
  }

  @Get("players/:playerId")
  @ApiZodOk(playerDetailSchema)
  player(@Scope() scope: WorkspaceScope, @Param("playerId", idParam) playerId: string) {
    return this.data.player(scope, playerId);
  }

  @Get("matches")
  @ApiZodQuery(matchFilterQuerySchema)
  @ApiZodOk(paginatedSchema(matchListItemSchema))
  matches(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(matchFilterQuerySchema)) q: MatchFilterQuery) {
    return this.data.matches(scope, q);
  }

  @Get("matches/:matchId")
  @ApiZodOk(matchDetailSchema)
  match(@Scope() scope: WorkspaceScope, @Param("matchId", idParam) matchId: string) {
    return this.data.match(scope, matchId);
  }
}
