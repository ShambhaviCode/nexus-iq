import { type DynamicModule, Module, type Type } from "@nestjs/common";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import type { Redis } from "ioredis";
import { LoggerModule } from "nestjs-pino";
import { AuthModule } from "./auth/auth.module";
import { DomainModule } from "./domain.module";
import { JwtAuthGuard } from "./auth/jwt-auth.guard";
import { ProblemDetailsFilter } from "./common/errors/problem-details.filter";
import { buildLoggerParams } from "./common/logging/logger.config";
import { REDIS, RedisModule } from "./common/redis/redis.module";
import { CsrfGuard } from "./common/security/csrf.guard";
import { buildThrottlerOptions } from "./common/throttling/throttling";
import { ClockModule } from "./common/time/clock.module";
import { APP_CONFIG, AppConfigModule } from "./config/config.module";
import { type AppConfig } from "./config/env.schema";
import { HealthController } from "./health/health.controller";
import { WorkspacesModule } from "./workspaces/workspaces.module";

/**
 * Root module. Persistence is injected so production binds Prisma and tests can bind an alternative
 * implementation of the same repository ports. The persistence module must be @Global and export
 * every abstract repository in src/persistence/repositories.ts. Product (domain) modules additionally
 * require the Prisma persistence module.
 */
export interface AppModuleOptions {
  /** Product modules need Prisma. Phase 2a auth/tenancy tests can run without them on in-memory persistence. */
  domain: boolean;
}

@Module({})
export class AppModule {
  static register(config: AppConfig, persistence: Type | DynamicModule, options: AppModuleOptions = { domain: true }): DynamicModule {
    return {
      module: AppModule,
      imports: [
        AppConfigModule.forRoot(config),
        LoggerModule.forRoot(buildLoggerParams(config)),
        ClockModule,
        RedisModule,
        ThrottlerModule.forRootAsync({
          inject: [APP_CONFIG, REDIS],
          useFactory: (cfg: AppConfig, redis: Redis) => buildThrottlerOptions(cfg, redis),
        }),
        persistence,
        AuthModule,
        WorkspacesModule,
        ...(options.domain ? [DomainModule] : []),
      ],
      controllers: [HealthController],
      providers: [
        // Guards run in registration order: rate limit → authenticate → CSRF.
        { provide: APP_GUARD, useClass: ThrottlerGuard },
        { provide: APP_GUARD, useExisting: JwtAuthGuard },
        { provide: APP_GUARD, useClass: CsrfGuard },
        { provide: APP_FILTER, useClass: ProblemDetailsFilter },
      ],
    };
  }
}
