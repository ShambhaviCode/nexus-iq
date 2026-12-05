import { Controller, Get, HttpStatus, Inject, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import type { Redis } from "ioredis";
import { Public } from "../auth/auth.decorators";
import { REDIS } from "../common/redis/redis.module";
import { DatabaseHealthProbe } from "../persistence/repositories";
import { SkipThrottle } from "@nestjs/throttler";

type DependencyStatus = "up" | "down";

@ApiTags("health")
@Public()
@SkipThrottle()
@Controller("health")
export class HealthController {
  constructor(
    private readonly db: DatabaseHealthProbe,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Liveness: the process is running. Never checks dependencies (avoids restart storms). */
  @Get("live")
  live(): { status: "ok" } {
    return { status: "ok" };
  }

  /** Readiness: dependencies reachable. 503 if any is down. Error details are not exposed. */
  @Get("ready")
  async ready(@Res({ passthrough: true }) res: Response): Promise<{ status: "ok" | "degraded"; checks: Record<string, DependencyStatus> }> {
    const [database, redis] = await Promise.all([
      withTimeout(this.db.ping()).then(up, down),
      withTimeout(this.redis.ping()).then(up, down),
    ]);
    const checks = { database, redis };
    const ok = Object.values(checks).every((s) => s === "up");
    if (!ok) res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return { status: ok ? "ok" : "degraded", checks };
  }
}

const up = (): DependencyStatus => "up";
const down = (): DependencyStatus => "down";

function withTimeout<T>(p: Promise<T>, ms = 2000): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms).unref())]);
}
