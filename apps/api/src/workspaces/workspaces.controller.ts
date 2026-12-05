import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiCookieAuth, ApiNoContentResponse, ApiTags } from "@nestjs/swagger";
import { z } from "zod";
import {
  type AddWorkspaceMemberRequest,
  type CreateWorkspaceRequest,
  type PaginationQuery,
  type UpdateWorkspaceMemberRequest,
  type WorkspaceDto,
  type WorkspaceMemberDto,
  addWorkspaceMemberRequestSchema,
  auditLogSchema,
  createWorkspaceRequestSchema,
  paginatedSchema,
  paginationQuerySchema,
  updateWorkspaceMemberRequestSchema,
  uuidSchema,
  workspaceMemberSchema,
  workspaceSchema,
} from "@nexus/shared";
import type { RequestMeta } from "../audit/audit.service";
import { CurrentUser, ReqMeta } from "../auth/auth.decorators";
import type { AuthenticatedUser } from "../auth/token.service";
import { ApiZodBody, ApiZodCreated, ApiZodOk, ApiZodQuery, ZodValidationPipe } from "../common/validation/zod";
import { RequireWorkspaceRole, Scope, WorkspaceAccessGuard } from "./workspace-access.guard";
import type { WorkspaceScope } from "./workspace-scope";
import { WorkspacesService } from "./workspaces.service";
import { toAuditLogDto, toMemberDto, toWorkspaceDto } from "./workspaces.presenter";

const memberPage = paginatedSchema(workspaceMemberSchema);
const auditPage = paginatedSchema(auditLogSchema);
const userIdParam = new ZodValidationPipe(uuidSchema);

@ApiTags("workspaces")
@ApiBearerAuth()
@ApiCookieAuth()
@Controller("v1/workspaces")
export class WorkspacesController {
  constructor(private readonly workspaces: WorkspacesService) {}

  @Get()
  @ApiZodOk(z.array(workspaceSchema))
  async listMine(@CurrentUser() user: AuthenticatedUser): Promise<WorkspaceDto[]> {
    return (await this.workspaces.listMine(user.userId)).map(toWorkspaceDto);
  }

  @Post()
  @ApiZodBody(createWorkspaceRequestSchema)
  @ApiZodCreated(workspaceSchema)
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(createWorkspaceRequestSchema)) body: CreateWorkspaceRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WorkspaceDto> {
    return toWorkspaceDto(await this.workspaces.create(user.userId, body, meta));
  }

  @Get(":workspaceId")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("VIEWER")
  @ApiZodOk(workspaceSchema)
  async get(@Scope() scope: WorkspaceScope): Promise<WorkspaceDto> {
    return toWorkspaceDto(await this.workspaces.get(scope));
  }

  @Get(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("VIEWER")
  @ApiZodQuery(paginationQuerySchema)
  @ApiZodOk(memberPage)
  async listMembers(
    @Scope() scope: WorkspaceScope,
    @Query(new ZodValidationPipe(paginationQuerySchema)) q: PaginationQuery,
  ): Promise<z.infer<typeof memberPage>> {
    const page = await this.workspaces.listMembers(scope, q.page, q.pageSize);
    return { items: page.items.map(toMemberDto), total: page.total, page: q.page, pageSize: q.pageSize };
  }

  @Post(":workspaceId/members")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("ADMIN")
  @ApiZodBody(addWorkspaceMemberRequestSchema)
  @ApiZodCreated(workspaceMemberSchema)
  async addMember(
    @Scope() scope: WorkspaceScope,
    @Body(new ZodValidationPipe(addWorkspaceMemberRequestSchema)) body: AddWorkspaceMemberRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WorkspaceMemberDto> {
    return toMemberDto(await this.workspaces.addMember(scope, body.email, body.role, meta));
  }

  @Patch(":workspaceId/members/:userId")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("ADMIN")
  @ApiZodBody(updateWorkspaceMemberRequestSchema)
  @ApiZodOk(workspaceMemberSchema)
  async updateMember(
    @Scope() scope: WorkspaceScope,
    @Param("userId", userIdParam) userId: string,
    @Body(new ZodValidationPipe(updateWorkspaceMemberRequestSchema)) body: UpdateWorkspaceMemberRequest,
    @ReqMeta() meta: RequestMeta,
  ): Promise<WorkspaceMemberDto> {
    return toMemberDto(await this.workspaces.updateMemberRole(scope, userId, body.role, meta));
  }

  @Delete(":workspaceId/members/:userId")
  @UseGuards(WorkspaceAccessGuard)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiNoContentResponse()
  async removeMember(
    @Scope() scope: WorkspaceScope,
    @Param("userId", userIdParam) userId: string,
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.workspaces.removeMember(scope, userId, meta);
  }

  @Get(":workspaceId/audit-logs")
  @UseGuards(WorkspaceAccessGuard)
  @RequireWorkspaceRole("ADMIN")
  @ApiZodQuery(paginationQuerySchema)
  @ApiZodOk(auditPage)
  async auditLogs(
    @Scope() scope: WorkspaceScope,
    @Query(new ZodValidationPipe(paginationQuerySchema)) q: PaginationQuery,
  ): Promise<z.infer<typeof auditPage>> {
    const page = await this.workspaces.listAuditLogs(scope, q.page, q.pageSize);
    return { items: page.items.map(toAuditLogDto), total: page.total, page: q.page, pageSize: q.pageSize };
  }
}
