import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import type { Request } from "express";
import { ForbiddenError } from "../errors/app-error";

export const CSRF_HEADER = "x-nexus-csrf";
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cookie-authenticated browsers must send a custom header on unsafe requests. A cross-site page
 * cannot add custom headers without a CORS preflight, which our CORS policy only grants to
 * configured origins. Requests authenticated with a Bearer token are not cookie-driven and are exempt.
 */
@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (SAFE_METHODS.has(req.method)) return true;
    if (req.headers.authorization?.startsWith("Bearer ")) return true;
    if (req.headers[CSRF_HEADER] === "1") return true;
    throw new ForbiddenError("CSRF_HEADER_MISSING", `Unsafe requests must include the ${CSRF_HEADER} header`);
  }
}
