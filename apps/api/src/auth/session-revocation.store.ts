import { Inject, Injectable } from "@nestjs/common";
import type { Redis } from "ioredis";
import { REDIS } from "../common/redis/redis.module";

/**
 * Denylist of revoked session families, so access tokens (stateless JWTs) stop working immediately
 * after logout or reuse detection instead of living until expiry. Entries only need to outlive the
 * longest-lived access token for that session.
 */
@Injectable()
export class SessionRevocationStore {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  private key(sessionFamilyId: string): string {
    return `nexus:revoked-session:${sessionFamilyId}`;
  }

  async revoke(sessionFamilyId: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(this.key(sessionFamilyId), "1", "EX", Math.max(1, ttlSeconds));
  }

  async isRevoked(sessionFamilyId: string): Promise<boolean> {
    return (await this.redis.exists(this.key(sessionFamilyId))) === 1;
  }
}
