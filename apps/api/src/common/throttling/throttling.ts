import { type ExecutionContext, SetMetadata } from "@nestjs/common";
import { type ThrottlerModuleOptions } from "@nestjs/throttler";
import type { Redis } from "ioredis";
import { type AppConfig } from "../../config/env.schema";
import { RedisThrottlerStorage } from "./redis-throttler.storage";

export const AUTH_RATE_LIMITED = "nexus:authRateLimited";
/** Applies the stricter per-IP "auth" limit in addition to the global limit. */
export const AuthRateLimit = () => SetMetadata(AUTH_RATE_LIMITED, true);

function isAuthRateLimited(ctx: ExecutionContext): boolean {
  return (
    Reflect.getMetadata(AUTH_RATE_LIMITED, ctx.getHandler()) === true ||
    Reflect.getMetadata(AUTH_RATE_LIMITED, ctx.getClass()) === true
  );
}

export function buildThrottlerOptions(config: AppConfig, redis: Redis): ThrottlerModuleOptions {
  return {
    storage: new RedisThrottlerStorage(redis),
    throttlers: [
      { name: "global", ttl: 60_000, limit: config.RATE_LIMIT_GLOBAL_PER_MINUTE },
      {
        name: "auth",
        ttl: 60_000,
        limit: config.RATE_LIMIT_AUTH_PER_MINUTE,
        blockDuration: 5 * 60_000,
        skipIf: (ctx) => !isAuthRateLimited(ctx),
      },
    ],
  };
}
