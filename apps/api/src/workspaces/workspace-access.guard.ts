import { type CanActivate, type ExecutionContext, Injectable, SetMetadata, createParamDecorator } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { WorkspaceRole } from "@nexus/shared";
import { type AuthenticatedRequest } from "../auth/auth.decorators";
import { UnauthorizedError } from "../common/errors/app-error";
import { WorkspaceAccessService } from "./workspace-access.service";
import type { WorkspaceScope } from "./workspace-scope";

export const MIN_WORKSPACE_ROLE = "nexus:minWorkspaceRole";
/** Route-level minimum role. Services re-check with scope.require(); this is an early rejection. */
export const RequireWorkspaceRole = (role: WorkspaceRole) => SetMetadata(MIN_WORKSPACE_ROLE, role);

type ScopedRequest = AuthenticatedRequest & { workspaceScope?: WorkspaceScope };

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  constructor(
    private readonly access: WorkspaceAccessService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<ScopedRequest>();
    if (!req.user) throw new UnauthorizedError();
    const workspaceId = req.params["workspaceId"];
    const scope = await this.access.resolve(req.user.userId, typeof workspaceId === "string" ? workspaceId : "");
    const minimum = this.reflector.getAllAndOverride<WorkspaceRole | undefined>(MIN_WORKSPACE_ROLE, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (minimum) scope.require(minimum);
    req.workspaceScope = scope;
    return true;
  }
}

export const Scope = createParamDecorator((_: unknown, ctx: ExecutionContext): WorkspaceScope => {
  const scope = ctx.switchToHttp().getRequest<ScopedRequest>().workspaceScope;
  if (!scope) throw new Error("WorkspaceAccessGuard must run before @Scope() is resolved");
  return scope;
});
