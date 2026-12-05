import { Injectable } from "@nestjs/common";
import { type WorkspaceRole, WORKSPACE_ROLE_RANK, type CreateWorkspaceRequest } from "@nexus/shared";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { ForbiddenError, NotFoundError } from "../common/errors/app-error";
import type { AuditLogRecord, Page, WorkspaceMemberRecord, WorkspaceRecord, WorkspaceWithRole } from "../persistence/records";
import { AuditLogRepository, UserRepository, WorkspaceRepository } from "../persistence/repositories";
import { WORKSPACE_NOT_FOUND } from "./workspace-access.service";
import type { WorkspaceScope } from "./workspace-scope";

const MEMBER_NOT_FOUND = () => new NotFoundError("MEMBER_NOT_FOUND", "Member not found");

/**
 * Workspace management. Every method that touches tenant data takes a WorkspaceScope and enforces its
 * own role requirements — it does not rely on the controller guard having done so.
 */
@Injectable()
export class WorkspacesService {
  constructor(
    private readonly workspaces: WorkspaceRepository,
    private readonly users: UserRepository,
    private readonly auditLogs: AuditLogRepository,
  ) {}

  listMine(userId: string): Promise<WorkspaceWithRole[]> {
    return this.workspaces.listForUser(userId);
  }

  async get(scope: WorkspaceScope): Promise<WorkspaceWithRole> {
    const ws = await this.workspaces.findMembership(scope.workspaceId, scope.userId);
    if (!ws) throw WORKSPACE_NOT_FOUND();
    return ws;
  }

  /** Requires OWNER or ADMIN of the organization. Non-members of the organization get 404. */
  async create(userId: string, input: CreateWorkspaceRequest, meta: RequestMeta): Promise<WorkspaceWithRole> {
    const orgRole = await this.workspaces.findOrganizationRole(input.organizationId, userId);
    if (!orgRole) throw new NotFoundError("ORGANIZATION_NOT_FOUND", "Organization not found");
    if (orgRole === "MEMBER") {
      throw new ForbiddenError("INSUFFICIENT_ORGANIZATION_ROLE", "Only organization owners and admins can create workspaces");
    }
    const ws: WorkspaceRecord = await this.workspaces.create(
      { organizationId: input.organizationId, name: input.name, slug: input.slug, ownerUserId: userId },
      AuditService.entry(
        AuditAction.WorkspaceCreated,
        { organizationId: input.organizationId, actorUserId: userId, entityType: "workspace", metadata: { slug: input.slug } },
        meta,
      ),
    );
    return { ...ws, role: "OWNER" };
  }

  async listMembers(scope: WorkspaceScope, page: number, pageSize: number): Promise<Page<WorkspaceMemberRecord>> {
    scope.require("VIEWER");
    return this.workspaces.listMembers(scope, { skip: (page - 1) * pageSize, take: pageSize });
  }

  async addMember(scope: WorkspaceScope, email: string, role: WorkspaceRole, meta: RequestMeta): Promise<WorkspaceMemberRecord> {
    scope.require("ADMIN");
    this.assertCanAssign(scope, role);
    const user = await this.users.findByEmail(email);
    // Workspace admins add existing accounts; invitations for unregistered emails arrive in Phase 5.
    if (!user || user.disabledAt) throw new NotFoundError("USER_NOT_FOUND", "No active account exists for that email");
    return this.workspaces.addMember(
      scope,
      user.id,
      role,
      this.auditEntry(scope, AuditAction.MemberAdded, user.id, { role }, meta),
    );
  }

  async updateMemberRole(scope: WorkspaceScope, userId: string, role: WorkspaceRole, meta: RequestMeta): Promise<WorkspaceMemberRecord> {
    scope.require("ADMIN");
    const target = await this.workspaces.findMember(scope, userId);
    if (!target) throw MEMBER_NOT_FOUND();
    this.assertCanManage(scope, target);
    this.assertCanAssign(scope, role);
    if (target.role === role) return target;
    return this.workspaces.updateMemberRole(
      scope,
      userId,
      role,
      this.auditEntry(scope, AuditAction.MemberRoleChanged, userId, { from: target.role, to: role }, meta),
    );
  }

  /** Admins remove members below their rank; any member may remove themselves (subject to last-owner rule). */
  async removeMember(scope: WorkspaceScope, userId: string, meta: RequestMeta): Promise<void> {
    const self = userId === scope.userId;
    if (!self) scope.require("ADMIN");
    const target = await this.workspaces.findMember(scope, userId);
    if (!target) throw MEMBER_NOT_FOUND();
    if (!self) this.assertCanManage(scope, target);
    await this.workspaces.removeMember(
      scope,
      userId,
      this.auditEntry(scope, AuditAction.MemberRemoved, userId, { role: target.role, selfRemoval: self }, meta),
    );
  }

  async listAuditLogs(scope: WorkspaceScope, page: number, pageSize: number): Promise<Page<AuditLogRecord>> {
    scope.require("ADMIN");
    return this.auditLogs.listForWorkspace(scope, { skip: (page - 1) * pageSize, take: pageSize });
  }

  /** Owners may manage anyone; others only members strictly below their own role. */
  private assertCanManage(scope: WorkspaceScope, target: WorkspaceMemberRecord): void {
    if (scope.role === "OWNER") return;
    if (WORKSPACE_ROLE_RANK[target.role] >= WORKSPACE_ROLE_RANK[scope.role]) {
      throw new ForbiddenError("CANNOT_MANAGE_MEMBER", "You can only manage members with a lower role than yours");
    }
  }

  private assertCanAssign(scope: WorkspaceScope, role: WorkspaceRole): void {
    if (scope.role === "OWNER") return;
    if (WORKSPACE_ROLE_RANK[role] >= WORKSPACE_ROLE_RANK[scope.role]) {
      throw new ForbiddenError("CANNOT_ASSIGN_ROLE", "You can only assign roles lower than your own");
    }
  }

  private auditEntry(
    scope: WorkspaceScope,
    action: (typeof AuditAction)[keyof typeof AuditAction],
    targetUserId: string,
    metadata: Record<string, unknown>,
    meta: RequestMeta,
  ) {
    return AuditService.entry(
      action,
      {
        organizationId: scope.organizationId,
        workspaceId: scope.workspaceId,
        actorUserId: scope.userId,
        entityType: "workspace_member",
        entityId: targetUserId,
        metadata,
      },
      meta,
    );
  }
}
