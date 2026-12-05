import { Inject, Injectable, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { type PrismaClient, createPrismaClient } from "@nexus/database";
import { APP_CONFIG } from "../../config/config.module";
import { type AppConfig } from "../../config/env.schema";
import { DatabaseHealthProbe } from "../../persistence/repositories";

export const PRISMA = Symbol("PRISMA");

export const prismaClientProvider = {
  provide: PRISMA,
  inject: [APP_CONFIG],
  useFactory: (config: AppConfig): PrismaClient => createPrismaClient(config.DATABASE_URL),
};

@Injectable()
export class PrismaLifecycle implements OnModuleInit, OnApplicationShutdown {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}
  async onModuleInit(): Promise<void> {
    await this.prisma.$connect();
  }
  async onApplicationShutdown(): Promise<void> {
    await this.prisma.$disconnect();
  }
}

@Injectable()
export class PrismaHealthProbe extends DatabaseHealthProbe {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }
  async ping(): Promise<void> {
    await this.prisma.$queryRaw`SELECT 1`;
  }
}
