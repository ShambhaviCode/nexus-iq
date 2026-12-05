import { Global, Module } from "@nestjs/common";
import {
  AuditLogRepository,
  DatabaseHealthProbe,
  RefreshTokenRepository,
  UserRepository,
  WorkspaceRepository,
} from "../../persistence/repositories";
import { PRISMA, PrismaHealthProbe, PrismaLifecycle, prismaClientProvider } from "./prisma.provider";
import {
  PrismaAuditLogRepository,
  PrismaRefreshTokenRepository,
  PrismaUserRepository,
  PrismaWorkspaceRepository,
} from "./prisma-repositories";

@Global()
@Module({
  providers: [
    prismaClientProvider,
    PrismaLifecycle,
    { provide: UserRepository, useClass: PrismaUserRepository },
    { provide: RefreshTokenRepository, useClass: PrismaRefreshTokenRepository },
    { provide: WorkspaceRepository, useClass: PrismaWorkspaceRepository },
    { provide: AuditLogRepository, useClass: PrismaAuditLogRepository },
    { provide: DatabaseHealthProbe, useClass: PrismaHealthProbe },
  ],
  // PRISMA is exported for product modules (DomainModule), which query tenant-scoped data directly.
  exports: [PRISMA, UserRepository, RefreshTokenRepository, WorkspaceRepository, AuditLogRepository, DatabaseHealthProbe],
})
export class PrismaPersistenceModule {}
