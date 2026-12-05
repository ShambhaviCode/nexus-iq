import type { CookieOptions, Request, Response } from "express";
import { type AppConfig } from "../config/env.schema";

export const ACCESS_COOKIE = "nx_access";
export const REFRESH_COOKIE = "nx_refresh";
/** Refresh cookie is only sent to the endpoints that consume it (behind any configured path prefix). */
export const refreshCookiePath = (config: AppConfig) => `${config.COOKIE_PATH_PREFIX}/v1/auth`;
export const TOKEN_TRANSPORT_HEADER = "x-nexus-token-transport";

/** Browsers get HttpOnly cookies (tokens never exposed to JS); programmatic clients opt into body transport. */
export function wantsBodyTransport(req: Request): boolean {
  return req.headers[TOKEN_TRANSPORT_HEADER] === "body";
}

function base(config: AppConfig): CookieOptions {
  return { httpOnly: true, secure: config.COOKIE_SECURE, domain: config.COOKIE_DOMAIN };
}

export function setSessionCookies(
  res: Response,
  config: AppConfig,
  session: { accessToken: string; accessTokenExpiresAt: Date; refreshToken: string; refreshTokenExpiresAt: Date },
): void {
  res.cookie(ACCESS_COOKIE, session.accessToken, {
    ...base(config),
    sameSite: "lax",
    path: "/",
    expires: session.accessTokenExpiresAt,
  });
  res.cookie(REFRESH_COOKIE, session.refreshToken, {
    ...base(config),
    sameSite: "strict",
    path: refreshCookiePath(config),
    expires: session.refreshTokenExpiresAt,
  });
}

export function clearSessionCookies(res: Response, config: AppConfig): void {
  res.clearCookie(ACCESS_COOKIE, { ...base(config), sameSite: "lax", path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...base(config), sameSite: "strict", path: refreshCookiePath(config) });
}

/** cookie-parser types cookies as `any`; narrow to a non-empty string before use. */
export function readCookie(req: Request, name: string): string | undefined {
  const value: unknown = req.cookies?.[name];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}
