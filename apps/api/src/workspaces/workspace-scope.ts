import { type WorkspaceRole, hasAtLeastRole } from "@nexus/shared";
import { ForbiddenError } from "../common/errors/app-error";

const MINT = Symbol("WorkspaceScope.mint");

/**
 * Proof that `userId` is a member of `workspaceId` with `role`, established by a database lookup.
 * The constructor requires a module-private symbol, so only {@link mintWorkspaceScope} — called
 * exclusively by WorkspaceAccessService — can create one. Repositories for tenant data require a
 * scope argument, so every tenant query is preceded by a membership check.
 */
export class WorkspaceScope {
  private constructor(
    token: symbol,
    public readonly workspaceId: string,
    public readonly organizationId: string,
    public readonly userId: string,
    public readonly role: WorkspaceRole,
  ) {
    if (token !== MINT) throw new Error("WorkspaceScope can only be created by WorkspaceAccessService");
    Object.freeze(this);
  }

  /** Service-layer authorization check. */
  require(minimum: WorkspaceRole): this {
    if (!hasAtLeastRole(this.role, minimum)) {
      throw new ForbiddenError("INSUFFICIENT_WORKSPACE_ROLE", `This action requires the ${minimum} role or higher`);
    }
    return this;
  }

  /** @internal Used only by WorkspaceAccessService. */
  static [MINT](workspaceId: string, organizationId: string, userId: string, role: WorkspaceRole): WorkspaceScope {
    return new WorkspaceScope(MINT, workspaceId, organizationId, userId, role);
  }
}

export function mintWorkspaceScope(
  workspaceId: string,
  organizationId: string,
  userId: string,
  role: WorkspaceRole,
): WorkspaceScope {
  return WorkspaceScope[MINT](workspaceId, organizationId, userId, role);
}
