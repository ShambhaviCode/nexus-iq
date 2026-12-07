import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, Res, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBody, ApiConsumes, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { z } from "zod";
import {
  type PaginationQuery,
  dataProviderSchema,
  dataQualityIssueSchema,
  gridImportRequestSchema,
  gridStatusSchema,
  type GridImportRequest,
  importBatchSchema,
  paginatedSchema,
  paginationQuerySchema,
  uuidSchema,
} from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { ReqMeta } from "../auth/auth.decorators";
import { ValidationFailedError } from "../common/errors/app-error";
import { ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "../workspaces/workspace-access.guard";
import type { WorkspaceScope } from "../workspaces/workspace-scope";
import { IngestionService } from "./ingestion.service";

const idParam = new ZodValidationPipe(uuidSchema);
/** Multer limit is a hard ceiling; the service enforces the configured IMPORT_MAX_BYTES. */
const MULTER_HARD_LIMIT = 50 * 1024 * 1024;

@ApiTags("data")
@Controller("v1/workspaces/:workspaceId")
@UseGuards(WorkspaceAccessGuard)
export class IngestionController {
  constructor(private readonly ingestion: IngestionService) {}

  @Get("data-providers")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(z.array(dataProviderSchema))
  providers() {
    return this.ingestion.providers();
  }

  @Post("imports")
  @RequireWorkspaceRole("ANALYST")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MULTER_HARD_LIMIT, files: 1 } }))
  @ApiConsumes("multipart/form-data")
  @ApiBody({ schema: { type: "object", required: ["file"], properties: { file: { type: "string", format: "binary" } } } })
  @ApiZodOk(importBatchSchema, "202 when queued, 200 when an identical file was already imported")
  async upload(
    @Scope() scope: WorkspaceScope,
    @UploadedFile() file: Express.Multer.File | undefined,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!file) throw new ValidationFailedError([{ path: "file", message: "A file field named 'file' is required" }]);
    const { batch, duplicate } = await this.ingestion.upload(scope, { fileName: file.originalname, content: file.buffer }, meta);
    res.status(duplicate ? HttpStatus.OK : HttpStatus.ACCEPTED);
    return batch;
  }

  @Post("imports/demo")
  @RequireWorkspaceRole("ANALYST")
  @ApiZodOk(importBatchSchema)
  async demo(@Scope() scope: WorkspaceScope, @ReqMeta() meta: RequestMeta, @Res({ passthrough: true }) res: Response) {
    const { batch, duplicate } = await this.ingestion.loadDemo(scope, meta);
    res.status(duplicate ? HttpStatus.OK : HttpStatus.ACCEPTED);
    return batch;
  }

  @Get("data-providers/grid")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(gridStatusSchema)
  gridStatus(@Scope() scope: WorkspaceScope) {
    return this.ingestion.gridStatus(scope);
  }

  @Post("imports/grid")
  @RequireWorkspaceRole("ANALYST")
  @ApiZodOk(importBatchSchema)
  async grid(
    @Scope() scope: WorkspaceScope,
    @Body(new ZodValidationPipe(gridImportRequestSchema)) body: GridImportRequest,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { batch, duplicate } = await this.ingestion.loadGrid(scope, body, meta);
    res.status(duplicate ? HttpStatus.OK : HttpStatus.ACCEPTED);
    return batch;
  }

  @Get("imports")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(paginationQuerySchema)
  @ApiZodOk(paginatedSchema(importBatchSchema))
  list(@Scope() scope: WorkspaceScope, @Query(new ZodValidationPipe(paginationQuerySchema)) q: PaginationQuery) {
    return this.ingestion.list(scope, q.page, q.pageSize);
  }

  @Get("imports/:importId")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(importBatchSchema)
  get(@Scope() scope: WorkspaceScope, @Param("importId", idParam) id: string) {
    return this.ingestion.get(scope, id);
  }

  @Get("imports/:importId/issues")
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(paginationQuerySchema)
  @ApiZodOk(paginatedSchema(dataQualityIssueSchema))
  issues(
    @Scope() scope: WorkspaceScope,
    @Param("importId", idParam) id: string,
    @Query(new ZodValidationPipe(paginationQuerySchema)) q: PaginationQuery,
  ) {
    return this.ingestion.issues(scope, id, q.page, q.pageSize);
  }

  @Post("imports/:importId/retry")
  @RequireWorkspaceRole("ANALYST")
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiZodOk(importBatchSchema)
  retry(@Scope() scope: WorkspaceScope, @Param("importId", idParam) id: string, @ReqMeta() meta: RequestMeta) {
    return this.ingestion.retry(scope, id, meta);
  }
}
