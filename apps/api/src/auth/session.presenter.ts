import type { SessionResponse, UserDto } from "@nexus/shared";
import type { UserRecord } from "../persistence/records";
import type { IssuedSession } from "./auth.service";

export function toUserDto(user: UserRecord): UserDto {
  return { id: user.id, email: user.email, displayName: user.displayName, createdAt: user.createdAt.toISOString() };
}

export function toSessionResponse(session: IssuedSession, includeTokens: boolean): SessionResponse {
  return {
    user: toUserDto(session.user),
    accessTokenExpiresAt: session.accessTokenExpiresAt.toISOString(),
    refreshTokenExpiresAt: session.refreshTokenExpiresAt.toISOString(),
    ...(includeTokens ? { accessToken: session.accessToken, refreshToken: session.refreshToken } : {}),
  };
}
