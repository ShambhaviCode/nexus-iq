import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { UnauthorizedError } from "../common/errors/app-error";
import { ACCESS_COOKIE, readCookie } from "./auth.cookies";
import { type AuthenticatedRequest, IS_PUBLIC } from "./auth.decorators";
import { SessionRevocationStore } from "./session-revocation.store";
import { TokenService } from "./token.service";

/** Global guard: every route requires a valid access token unless decorated with @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly revocations: SessionRevocationStore,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = req.headers.authorization;
    const token = header?.startsWith("Bearer ") ? header.slice(7).trim() : readCookie(req, ACCESS_COOKIE);
    if (!token) throw new UnauthorizedError("AUTHENTICATION_REQUIRED", "Authentication required");

    const user = this.tokens.verifyAccessToken(token);
    if (await this.revocations.isRevoked(user.sessionFamilyId)) {
      throw new UnauthorizedError("SESSION_REVOKED", "This session has been signed out");
    }
    req.user = user;
    return true;
  }
}
