import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import { Clock } from "../common/time/clock";
import { UnauthorizedError } from "../common/errors/app-error";

export interface AccessTokenClaims {
  sub: string;
  sid: string;
  typ: "access";
  iat: number;
  exp: number;
}

export interface AuthenticatedUser {
  userId: string;
  sessionFamilyId: string;
}

const REFRESH_TOKEN_BYTES = 32;

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  issueAccessToken(userId: string, sessionFamilyId: string): { token: string; expiresAt: Date } {
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    const exp = iat + this.config.ACCESS_TOKEN_TTL_SECONDS;
    const claims: AccessTokenClaims = { sub: userId, sid: sessionFamilyId, typ: "access", iat, exp };
    const token = this.jwt.sign(claims, {
      secret: this.config.JWT_ACCESS_SECRET,
      algorithm: "HS256",
      issuer: this.config.JWT_ISSUER,
      audience: this.config.JWT_AUDIENCE,
    });
    return { token, expiresAt: new Date(exp * 1000) };
  }

  /** Verifies signature, algorithm, issuer, audience, expiry (against the injected clock) and token type. */
  verifyAccessToken(token: string): AuthenticatedUser {
    let claims: Partial<AccessTokenClaims>;
    try {
      claims = this.jwt.verify<AccessTokenClaims>(token, {
        secret: this.config.JWT_ACCESS_SECRET,
        algorithms: ["HS256"],
        issuer: this.config.JWT_ISSUER,
        audience: this.config.JWT_AUDIENCE,
        clockTimestamp: Math.floor(this.clock.now().getTime() / 1000),
      });
    } catch (err) {
      const expired = err instanceof Error && err.name === "TokenExpiredError";
      throw new UnauthorizedError(
        expired ? "ACCESS_TOKEN_EXPIRED" : "INVALID_ACCESS_TOKEN",
        expired ? "Access token has expired" : "Invalid access token",
      );
    }
    if (claims.typ !== "access" || typeof claims.sub !== "string" || typeof claims.sid !== "string") {
      throw new UnauthorizedError("INVALID_ACCESS_TOKEN", "Invalid access token");
    }
    return { userId: claims.sub, sessionFamilyId: claims.sid };
  }

  /** Opaque, 256-bit, URL-safe refresh token. Only its SHA-256 is persisted. */
  generateRefreshToken(): { token: string; hash: string } {
    const token = randomBytes(REFRESH_TOKEN_BYTES).toString("base64url");
    return { token, hash: TokenService.hashRefreshToken(token) };
  }

  static hashRefreshToken(token: string): string {
    return createHash("sha256").update(token, "utf8").digest("hex");
  }

  refreshTokenExpiry(from: Date): Date {
    return new Date(from.getTime() + this.config.REFRESH_TOKEN_TTL_DAYS * 86_400_000);
  }
}
