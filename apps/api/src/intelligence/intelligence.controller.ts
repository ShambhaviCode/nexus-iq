import { Body, Controller, Get, Param, Post, Query, UseGuards } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { Throttle } from "@nestjs/throttler";
import {
  type AskIntelligenceRequest,
  type PaginationQuery,
  askIntelligenceRequestSchema,
  intelligenceQuerySchema,
  intelligenceStatusSchema,
  paginatedSchema,
  paginationQuerySchema,
  uuidSchema,
} from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { ReqMeta } from "../auth/auth.decorators";
import { ApiZodBody, ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { IntelligenceService } from "./intelligence.service";

@ApiTags("intelligence")
@Controller("v1/workspaces/:workspaceId/intelligence")
@UseGuards(WorkspaceAccessGuard)
export class IntelligenceController {
  constructor(private readonly intelligence: IntelligenceService) {}

  @Get("status")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(intelligenceStatusSchema)
  status() {
    return this.intelligence.status();
  }

  /** LLM calls are expensive: tighter per-IP limit than the global default. */
  @Post("queries")
  @RequireWorkspaceRole("COACH")
  @Throttle({ global: { limit: 20, ttl: 60_000 } })
  @ApiZodBody(askIntelligenceRequestSchema)
  @ApiZodOk(intelligenceQuerySchema)
  ask(
    @Scope() scope: WorkspaceScope,
    @Body(new ZodValidationPipe(askIntelligenceRequestSchema)) body: AskIntelligenceRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.intelligence.ask(scope, body, meta);
  }

  @Get("queries")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(paginationQuerySchema)
  @ApiZodOk(paginatedSchema(intelligenceQuerySchema))
  list(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(paginationQuerySchema)) q: PaginationQuery) {
    return this.intelligence.list(scope, q.page, q.pageSize);
  }

  @Get("queries/:queryId")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(intelligenceQuerySchema)
  get(@Scope() scope: WorkspaceScope, @Param("queryId", new ZodValidationPipe(uuidSchema)) id: string) {
    return this.intelligence.get(scope, id);
  }
}
