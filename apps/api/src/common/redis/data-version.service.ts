import { Inject, Injectable } from "@nestjs/common";
import type { Redis } from "ioredis";
import { REDIS } from "./redis.module";

/**
 * Monotonic per-workspace counter bumped after every import. Cached analytics include it in their key,
 * so new data invalidates every cached result for that workspace without scanning keys.
 */
@Injectable()
export class DataVersionService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async current(workspaceId: string): Promise<number> {
    return Number((await this.redis.get(`nexus:data-version:${workspaceId}`)) ?? "0");
  }

  async bump(workspaceId: string): Promise<number> {
    return this.redis.incr(`nexus:data-version:${workspaceId}`);
  }
}
