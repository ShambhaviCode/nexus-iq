import { type ExecutionContext, SetMetadata, createParamDecorator } from "@nestjs/common";
import type { Request } from "express";
import type { RequestMeta } from "../audit/audit.service";
import { UnauthorizedError } from "../common/errors/app-error";
import type { AuthenticatedUser } from "./token.service";

export const IS_PUBLIC = "nexus:isPublic";
/** Opts a route out of the global JWT guard. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

export type AuthenticatedRequest = Request & { user?: AuthenticatedUser; id?: string };

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthenticatedUser => {
  const req = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
  if (!req.user) throw new UnauthorizedError();
  return req.user;
});

export function requestMetaOf(req: AuthenticatedRequest): RequestMeta {
  return {
    requestId: typeof req.id === "string" ? req.id : null,
    ipAddress: req.ip ?? null,
    userAgent: typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : null,
  };
}

export const ReqMeta = createParamDecorator((_: unknown, ctx: ExecutionContext): RequestMeta =>
  requestMetaOf(ctx.switchToHttp().getRequest<AuthenticatedRequest>()),
);
