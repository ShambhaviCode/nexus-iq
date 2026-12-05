import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post, UseGuards } from "@nestjs/common";
import { ApiNoContentResponse, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import { type CreateReportRequest, createReportRequestSchema, reportListItemSchema, reportSchema, uuidSchema } from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { ReqMeta } from "../auth/auth.decorators";
import { ApiZodBody, ApiZodCreated, ApiZodOk, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { ReportsService } from "./reports.service";

const idParam = new ZodValidationPipe(uuidSchema);

@ApiTags("reports")
@Controller("v1/workspaces/:workspaceId/reports")
@UseGuards(WorkspaceAccessGuard)
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get()
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(z.array(reportListItemSchema))
  list(@Scope() scope: WorkspaceScope) {
    return this.reports.list(scope);
  }

  @Post()
  @RequireWorkspaceRole("COACH")
  @ApiZodBody(createReportRequestSchema)
  @ApiZodCreated(reportSchema)
  create(
    @Scope() scope: WorkspaceScope,
    @Body(new ZodValidationPipe(createReportRequestSchema)) body: CreateReportRequest,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.reports.create(scope, body, meta);
  }

  @Get(":reportId")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(reportSchema)
  get(@Scope() scope: WorkspaceScope, @Param("reportId", idParam) id: string) {
    return this.reports.get(scope, id);
  }

  @Delete(":reportId")
  @RequireWorkspaceRole("COACH")
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async remove(@Scope() scope: WorkspaceScope, @Param("reportId", idParam) id: string, @ReqMeta() meta: RequestMeta) {
    await this.reports.remove(scope, id, meta);
  }
}
