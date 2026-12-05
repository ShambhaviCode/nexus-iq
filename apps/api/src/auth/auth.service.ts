import { randomBytes, randomUUID } from "node:crypto";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { type LoginRequest, type RegisterRequest, slugify } from "@nexus/shared";
import { AuditAction, AuditService, type RequestMeta } from "../audit/audit.service";
import { ConflictError, UnauthorizedError } from "../common/errors/app-error";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";
import { Clock } from "../common/time/clock";
import type { RefreshTokenRecord, UserRecord } from "../persistence/records";
import { RefreshTokenRepository, UserRepository } from "../persistence/repositories";
import { PasswordHasher } from "./password-hasher.service";
import { SessionRevocationStore } from "./session-revocation.store";
import { TokenService } from "./token.service";

export interface IssuedSession {
  user: UserRecord;
  accessToken: string;
  accessTokenExpiresAt: Date;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}

const INVALID_CREDENTIALS = () => new UnauthorizedError("INVALID_CREDENTIALS", "Invalid email or password");
const INVALID_REFRESH = () => new UnauthorizedError("INVALID_REFRESH_TOKEN", "Invalid refresh token");
const ORG_SLUG_ATTEMPTS = 4;
/** Retryable: another request rotated this token moments ago; the client should retry with its current token/cookie. */
const REFRESH_RACE = () =>
  new ConflictError("REFRESH_RACE", "This session was refreshed by a concurrent request; retry with the latest token");

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly users: UserRepository,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly clock: Clock,
    private readonly revocations: SessionRevocationStore,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async register(input: RegisterRequest, meta: RequestMeta): Promise<IssuedSession> {
    const passwordHash = await this.hasher.hash(input.password);
    const baseSlug = slugify(input.organizationName) || "org";

    for (let attempt = 0; attempt < ORG_SLUG_ATTEMPTS; attempt++) {
      const organizationSlug = attempt === 0 ? baseSlug : `${baseSlug.slice(0, 70)}-${randomBytes(3).toString("hex")}`;
      try {
        const { user } = await this.users.register({
          email: input.email,
          passwordHash,
          displayName: input.displayName,
          organizationName: input.organizationName,
          organizationSlug,
          workspaceName: "Main",
          workspaceSlug: "main",
          audit: AuditService.entry(
            AuditAction.UserRegistered,
            { entityType: "user", metadata: { organizationSlug } },
            meta,
          ),
        });
        return this.startSession(user, meta);
      } catch (err) {
        if (err instanceof ConflictError && err.code === "ORGANIZATION_SLUG_TAKEN") continue;
        throw err;
      }
    }
    throw new ConflictError("ORGANIZATION_SLUG_TAKEN", "Could not allocate an organization identifier; try another name");
  }

  async login(input: LoginRequest, meta: RequestMeta): Promise<IssuedSession> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      await this.hasher.verifyAgainstDummy(input.password);
      await this.audit.record(AuditAction.LoginFailed, { entityType: "user", metadata: { email: input.email, reason: "unknown_email" } }, meta);
      throw INVALID_CREDENTIALS();
    }
    const ok = await this.hasher.verify(user.passwordHash, input.password);
    if (!ok || user.disabledAt) {
      await this.audit.record(
        AuditAction.LoginFailed,
        { actorUserId: user.id, entityType: "user", entityId: user.id, metadata: { reason: ok ? "disabled" : "bad_password" } },
        meta,
      );
      throw INVALID_CREDENTIALS();
    }
    await this.users.recordLogin(user.id, this.clock.now());
    await this.audit.record(AuditAction.LoginSucceeded, { actorUserId: user.id, entityType: "user", entityId: user.id }, meta);
    return this.startSession(user, meta);
  }

  /**
   * Rotates a refresh token. Presenting a token that was already rotated (or revoked for reuse)
   * means it was copied: the whole family is revoked and the caller must log in again.
   * Rotation does not extend the session: the new token inherits the original absolute expiry.
   */
  async refresh(rawToken: string, meta: RequestMeta): Promise<IssuedSession> {
    const now = this.clock.now();
    const current = await this.refreshTokens.findByHash(TokenService.hashRefreshToken(rawToken));
    if (!current) throw INVALID_REFRESH();

    if (current.revokedAt) {
      if (current.revocationReason === "ROTATED" && this.withinReuseGrace(current.revokedAt, now)) throw REFRESH_RACE();
      if (current.revocationReason === "ROTATED" || current.revocationReason === "REUSE_DETECTED") {
        await this.handleReuse(current, meta);
      }
      throw INVALID_REFRESH();
    }
    if (current.expiresAt.getTime() <= now.getTime()) {
      throw new UnauthorizedError("REFRESH_TOKEN_EXPIRED", "Session has expired; please sign in again");
    }

    const user = await this.users.findById(current.userId);
    if (!user || user.disabledAt) {
      await this.refreshTokens.revokeFamily(current.familyId, "LOGOUT", now);
      throw INVALID_REFRESH();
    }

    const next = this.tokens.generateRefreshToken();
    const rotated = await this.refreshTokens.rotate(
      current.id,
      {
        userId: user.id,
        familyId: current.familyId,
        tokenHash: next.hash,
        expiresAt: current.expiresAt,
        userAgent: meta.userAgent ?? null,
        ipAddress: meta.ipAddress ?? null,
      },
      now,
    );
    if (!rotated) {
      // A concurrent request rotated the same token between our read and write: benign race.
      throw REFRESH_RACE();
    }

    await this.audit.record(
      AuditAction.TokenRefreshed,
      { actorUserId: user.id, entityType: "session", entityId: current.familyId },
      meta,
    );
    const access = this.tokens.issueAccessToken(user.id, current.familyId);
    return {
      user,
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: next.token,
      refreshTokenExpiresAt: rotated.expiresAt,
    };
  }

  /** Revokes the presented token's whole family. Idempotent; unknown tokens are ignored. */
  async logout(rawToken: string | undefined, meta: RequestMeta): Promise<void> {
    if (!rawToken) return;
    const token = await this.refreshTokens.findByHash(TokenService.hashRefreshToken(rawToken));
    if (!token) return;
    const revoked = await this.refreshTokens.revokeFamily(token.familyId, "LOGOUT", this.clock.now());
    await this.revokeAccess(token.familyId);
    if (revoked > 0) {
      await this.audit.record(
        AuditAction.LoggedOut,
        { actorUserId: token.userId, entityType: "session", entityId: token.familyId },
        meta,
      );
    }
  }

  async getUser(userId: string): Promise<UserRecord> {
    const user = await this.users.findById(userId);
    if (!user || user.disabledAt) throw new UnauthorizedError();
    return user;
  }

  private async startSession(user: UserRecord, meta: RequestMeta): Promise<IssuedSession> {
    const now = this.clock.now();
    const familyId = randomUUID();
    const refresh = this.tokens.generateRefreshToken();
    const stored = await this.refreshTokens.create({
      userId: user.id,
      familyId,
      tokenHash: refresh.hash,
      expiresAt: this.tokens.refreshTokenExpiry(now),
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
    });
    const access = this.tokens.issueAccessToken(user.id, familyId);
    return {
      user,
      accessToken: access.token,
      accessTokenExpiresAt: access.expiresAt,
      refreshToken: refresh.token,
      refreshTokenExpiresAt: stored.expiresAt,
    };
  }

  private withinReuseGrace(revokedAt: Date, now: Date): boolean {
    return now.getTime() - revokedAt.getTime() <= this.config.REFRESH_REUSE_GRACE_SECONDS * 1000;
  }

  /** Makes outstanding access tokens of the family unusable immediately. */
  private revokeAccess(familyId: string): Promise<void> {
    return this.revocations.revoke(familyId, this.config.ACCESS_TOKEN_TTL_SECONDS + 60);
  }

  private async handleReuse(token: RefreshTokenRecord, meta: RequestMeta): Promise<void> {
    const revoked = await this.refreshTokens.revokeFamily(token.familyId, "REUSE_DETECTED", this.clock.now());
    await this.revokeAccess(token.familyId);
    this.logger.warn({ familyId: token.familyId, userId: token.userId, revoked }, "Refresh token reuse detected");
    await this.audit.record(
      AuditAction.RefreshTokenReuseDetected,
      { actorUserId: token.userId, entityType: "session", entityId: token.familyId, metadata: { revokedCount: revoked } },
      meta,
    );
  }
}
