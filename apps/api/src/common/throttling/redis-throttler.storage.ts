import type { ThrottlerStorage } from "@nestjs/throttler";
import type { ThrottlerStorageRecord } from "@nestjs/throttler/dist/throttler-storage-record.interface";
import type { Redis } from "ioredis";

/**
 * Fixed-window counter with optional block period, executed atomically in Redis so limits hold
 * across API replicas. (The community Redis storage package does not declare NestJS 12 support.)
 *
 * KEYS[1] hit counter, KEYS[2] block marker. ARGV: ttlMs, limit, blockMs.
 * Returns {hits, hitsTtlMs, blocked(0|1), blockTtlMs}.
 */
const SCRIPT = `
local hits = redis.call('INCR', KEYS[1])
if hits == 1 then redis.call('PEXPIRE', KEYS[1], ARGV[1]) end
local hitsTtl = redis.call('PTTL', KEYS[1])
local blockTtl = redis.call('PTTL', KEYS[2])
if blockTtl > 0 then return {hits, hitsTtl, 1, blockTtl} end
if hits > tonumber(ARGV[2]) then
  redis.call('SET', KEYS[2], '1', 'PX', ARGV[3])
  return {hits, hitsTtl, 1, tonumber(ARGV[3])}
end
return {hits, hitsTtl, 0, 0}
`;

export class RedisThrottlerStorage implements ThrottlerStorage {
  constructor(
    private readonly redis: Redis,
    private readonly prefix = "nexus:throttle",
  ) {}

  async increment(
    key: string,
    ttl: number,
    limit: number,
    blockDuration: number,
    throttlerName: string,
  ): Promise<ThrottlerStorageRecord> {
    const base = `${this.prefix}:${throttlerName}:${key}`;
    const block = blockDuration > 0 ? blockDuration : ttl;
    const raw: unknown = await this.redis.eval(SCRIPT, 2, `${base}:hits`, `${base}:block`, ttl, limit, block);
    if (!Array.isArray(raw)) throw new Error("Unexpected throttler script result");
    const values: unknown[] = Array.from(raw);
    const [hits, hitsTtlMs, blocked, blockTtlMs] = values;
    if (typeof hits !== "number" || typeof hitsTtlMs !== "number" || typeof blocked !== "number" || typeof blockTtlMs !== "number") {
      throw new Error("Unexpected throttler script result");
    }
    return {
      totalHits: hits,
      timeToExpire: Math.max(0, Math.ceil(hitsTtlMs / 1000)),
      isBlocked: blocked === 1,
      timeToBlockExpire: Math.max(0, Math.ceil(blockTtlMs / 1000)),
    };
  }
}
