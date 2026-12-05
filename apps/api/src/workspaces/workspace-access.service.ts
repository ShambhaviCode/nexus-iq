import { Injectable } from "@nestjs/common";
import { uuidSchema } from "@nexus/shared";
import { NotFoundError } from "../common/errors/app-error";
import { WorkspaceRepository } from "../persistence/repositories";
import { type WorkspaceScope, mintWorkspaceScope } from "./workspace-scope";

export const WORKSPACE_NOT_FOUND = () => new NotFoundError("WORKSPACE_NOT_FOUND", "Workspace not found");

/**
 * The only place a WorkspaceScope is created. Non-members receive 404 (not 403) so the existence
 * of other tenants' workspaces is never revealed.
 */
@Injectable()
export class WorkspaceAccessService {
  constructor(private readonly workspaces: WorkspaceRepository) {}

  async resolve(userId: string, workspaceId: string): Promise<WorkspaceScope> {
    if (!uuidSchema.safeParse(workspaceId).success) throw WORKSPACE_NOT_FOUND();
    const membership = await this.workspaces.findMembership(workspaceId, userId);
    if (!membership) throw WORKSPACE_NOT_FOUND();
    return mintWorkspaceScope(membership.id, membership.organizationId, userId, membership.role);
  }
}
