import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiNoContentResponse, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { type SaveDraftScenarioRequest, draftScenarioSchema, saveDraftScenarioRequestSchema, uuidSchema } from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { ReqMeta } from "../auth/auth.decorators";
import { ApiZodBody, ApiZodCreated, ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { DraftService } from "./draft.service";

const idParam = new ZodValidationPipe(uuidSchema);
const compareQuerySchema = z.object({
  a: z.uuid(),
  b: z.uuid(),
  gameA: z.coerce.number().int().min(0).max(4).optional(),
  gameB: z.coerce.number().int().min(0).max(4).optional(),
});

@ApiTags("draft")
@Controller("v1/workspaces/:workspaceId/draft-scenarios")
@UseGuards(WorkspaceAccessGuard)
export class DraftController {
  constructor(private readonly drafts: DraftService) {}

  @Get()
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(z.array(draftScenarioSchema))
  list(@Scope() scope: WorkspaceScope) {
    return this.drafts.list(scope);
  }

  @Get("compare")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(compareQuerySchema)
  compare(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(compareQuerySchema)) q: z.infer<typeof compareQuerySchema>) {
    return this.drafts.compare(scope, { id: q.a, game: q.gameA }, { id: q.b, game: q.gameB });
  }

  @Get(":scenarioId")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(draftScenarioSchema)
  get(@Scope() scope: WorkspaceScope, @Param("scenarioId", idParam) id: string) {
    return this.drafts.get(scope, id);
  }

  @Post()
  @RequireWorkspaceRole("COACH")
  @ApiZodBody(saveDraftScenarioRequestSchema)
  @ApiZodCreated(draftScenarioSchema)
  create(
    @Scope() scope: WorkspaceScope,
    @Body(new ZodValidationPipe(saveDraftScenarioRequestSchema)) body: SaveDraftScenarioRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.drafts.create(scope, body, meta);
  }

  @Put(":scenarioId")
  @RequireWorkspaceRole("COACH")
  @ApiZodBody(saveDraftScenarioRequestSchema)
  @ApiZodOk(draftScenarioSchema)
  update(
    @Scope() scope: WorkspaceScope,
    @Param("scenarioId", idParam) id: string,
    @Body(new ZodValidationPipe(saveDraftScenarioRequestSchema)) body: SaveDraftScenarioRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.drafts.update(scope, id, body, meta);
  }

  @Delete(":scenarioId")
  @RequireWorkspaceRole("COACH")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@Scope() scope: WorkspaceScope, @Param("scenarioId", idParam) id: string, @ReqMeta() meta: RequestMeta) {
    await this.drafts.remove(scope, id, meta);
  }
}
