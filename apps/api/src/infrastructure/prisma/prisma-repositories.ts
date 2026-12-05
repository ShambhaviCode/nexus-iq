import { Inject, Injectable } from "@nestjs/common";
import type { Prisma, PrismaClient } from "@nexus/database";
import type { WorkspaceRole } from "@nexus/shared";
import { ConflictError, NotFoundError } from "../../common/errors/app-error";
import type {
  AuditLogEntry,
  AuditLogRecord,
  JsonObject,
  OrganizationRole,
  Page,
  RefreshTokenRecord,
  UserRecord,
  WorkspaceMemberRecord,
  WorkspaceRecord,
  WorkspaceWithRole,
} from "../../persistence/records";
import {
  AuditLogRepository,
  type NewRefreshToken,
  RefreshTokenRepository,
  type RegistrationInput,
  type RegistrationResult,
  UserRepository,
  WorkspaceRepository,
} from "../../persistence/repositories";
import type { WorkspaceScope } from "../../workspaces/workspace-scope";
import { isRecordNotFound, isUniqueViolation, jsonOrDbNull } from "./prisma-errors";
import { PRISMA } from "./prisma.provider";

type Tx = Prisma.TransactionClient;

const userSelect = {
  id: true,
  email: true,
  passwordHash: true,
  displayName: true,
  disabledAt: true,
  lastLoginAt: true,
  createdAt: true,
} as const;

const workspaceSelect = { id: true, organizationId: true, name: true, slug: true, createdAt: true } as const;

function auditData(entry: AuditLogEntry): Prisma.AuditLogUncheckedCreateInput {
  return {
    organizationId: entry.organizationId ?? null,
    workspaceId: entry.workspaceId ?? null,
    actorUserId: entry.actorUserId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    metadata: jsonOrDbNull(entry.metadata),
    requestId: entry.requestId ?? null,
    ipAddress: entry.ipAddress ?? null,
    userAgent: entry.userAgent ?? null,
  };
}

function isJsonObject(value: Prisma.JsonValue | null): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

@Injectable()
export class PrismaUserRepository extends UserRepository {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  findByEmail(email: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: userSelect });
  }

  findById(id: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { id }, select: userSelect });
  }

  async register(input: RegistrationInput): Promise<RegistrationResult> {
    try {
      return await this.prisma.$transaction(async (tx: Tx) => {
        const user = await tx.user.create({
          data: { email: input.email.toLowerCase(), passwordHash: input.passwordHash, displayName: input.displayName },
          select: userSelect,
        });
        const organization = await tx.organization.create({
          data: { name: input.organizationName, slug: input.organizationSlug, members: { create: { userId: user.id, role: "OWNER" } } },
          select: { id: true, name: true, slug: true, createdAt: true },
        });
        const workspace = await tx.workspace.create({
          data: {
            organizationId: organization.id,
            name: input.workspaceName,
            slug: input.workspaceSlug,
            members: { create: { userId: user.id, role: "OWNER" } },
          },
          select: workspaceSelect,
        });
        await tx.auditLog.create({
          data: auditData({
            ...input.audit,
            organizationId: organization.id,
            workspaceId: workspace.id,
            actorUserId: user.id,
            entityId: user.id,
          }),
        });
        return { user, organization, workspace };
      });
    } catch (err) {
      if (isUniqueViolation(err, "email")) throw new ConflictError("EMAIL_TAKEN", "An account with this email already exists");
      if (isUniqueViolation(err, "slug")) throw new ConflictError("ORGANIZATION_SLUG_TAKEN", "Organization identifier taken");
      throw err;
    }
  }

  async recordLogin(userId: string, at: Date): Promise<void> {
    await this.prisma.user.update({ where: { id: userId }, data: { lastLoginAt: at }, select: { id: true } });
  }
}

class RotationLostRace extends Error {}

@Injectable()
export class PrismaRefreshTokenRepository extends RefreshTokenRepository {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  create(token: NewRefreshToken): Promise<RefreshTokenRecord> {
    return this.prisma.refreshToken.create({ data: token });
  }

  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  async rotate(currentId: string, next: NewRefreshToken, at: Date): Promise<RefreshTokenRecord | null> {
    try {
      return await this.prisma.$transaction(async (tx: Tx) => {
        const created = await tx.refreshToken.create({ data: next });
        // Conditional update: a concurrent rotation that committed first leaves count = 0.
        const { count } = await tx.refreshToken.updateMany({
          where: { id: currentId, revokedAt: null },
          data: { revokedAt: at, revocationReason: "ROTATED", replacedById: created.id },
        });
        if (count !== 1) throw new RotationLostRace();
        return created;
      });
    } catch (err) {
      if (err instanceof RotationLostRace) return null;
      throw err;
    }
  }

  async revokeFamily(familyId: string, reason: "ROTATED" | "LOGOUT" | "REUSE_DETECTED" | "PASSWORD_CHANGED", at: Date): Promise<number> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: at, revocationReason: reason },
    });
    return count;
  }
}

const LAST_OWNER = () => new ConflictError("LAST_OWNER", "A workspace must keep at least one owner");
const MEMBER_NOT_FOUND = () => new NotFoundError("MEMBER_NOT_FOUND", "Member not found");

@Injectable()
export class PrismaWorkspaceRepository extends WorkspaceRepository {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  async listForUser(userId: string): Promise<WorkspaceWithRole[]> {
    const rows = await this.prisma.workspaceMember.findMany({
      where: { userId },
      select: { role: true, workspace: { select: workspaceSelect } },
      orderBy: { workspace: { name: "asc" } },
    });
    return rows.map((r) => ({ ...r.workspace, role: r.role }));
  }

  async findMembership(workspaceId: string, userId: string): Promise<WorkspaceWithRole | null> {
    const row = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      select: { role: true, workspace: { select: workspaceSelect } },
    });
    return row ? { ...row.workspace, role: row.role } : null;
  }

  async findOrganizationRole(organizationId: string, userId: string): Promise<OrganizationRole | null> {
    const row = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: { role: true },
    });
    return row?.role ?? null;
  }

  async create(
    input: { organizationId: string; name: string; slug: string; ownerUserId: string },
    audit: AuditLogEntry,
  ): Promise<WorkspaceRecord> {
    try {
      return await this.prisma.$transaction(async (tx: Tx) => {
        const ws = await tx.workspace.create({
          data: {
            organizationId: input.organizationId,
            name: input.name,
            slug: input.slug,
            members: { create: { userId: input.ownerUserId, role: "OWNER" } },
          },
          select: workspaceSelect,
        });
        await tx.auditLog.create({ data: auditData({ ...audit, workspaceId: ws.id, entityId: ws.id }) });
        return ws;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError("WORKSPACE_SLUG_TAKEN", "A workspace with this slug already exists");
      throw err;
    }
  }

  async listMembers(scope: WorkspaceScope, page: { skip: number; take: number }): Promise<Page<WorkspaceMemberRecord>> {
    const where = { workspaceId: scope.workspaceId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.workspaceMember.findMany({
        where,
        select: memberSelect,
        orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
        skip: page.skip,
        take: page.take,
      }),
      this.prisma.workspaceMember.count({ where }),
    ]);
    return { items: rows.map(toMember), total };
  }

  async findMember(scope: WorkspaceScope, userId: string): Promise<WorkspaceMemberRecord | null> {
    const row = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId: scope.workspaceId, userId } },
      select: memberSelect,
    });
    return row ? toMember(row) : null;
  }

  async addMember(scope: WorkspaceScope, userId: string, role: WorkspaceRole, audit: AuditLogEntry): Promise<WorkspaceMemberRecord> {
    try {
      return await this.prisma.$transaction(async (tx: Tx) => {
        const row = await tx.workspaceMember.create({
          data: { workspaceId: scope.workspaceId, userId, role, addedById: scope.userId },
          select: memberSelect,
        });
        await tx.auditLog.create({ data: auditData({ ...audit, workspaceId: scope.workspaceId, entityId: userId }) });
        return toMember(row);
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw new ConflictError("ALREADY_MEMBER", "User is already a member of this workspace");
      throw err;
    }
  }

  async updateMemberRole(scope: WorkspaceScope, userId: string, role: WorkspaceRole, audit: AuditLogEntry): Promise<WorkspaceMemberRecord> {
    return this.withOwnerLock(scope, async (tx) => {
      try {
        const row = await tx.workspaceMember.update({
          where: { workspaceId_userId: { workspaceId: scope.workspaceId, userId } },
          data: { role },
          select: memberSelect,
        });
        await tx.auditLog.create({ data: auditData({ ...audit, workspaceId: scope.workspaceId, entityId: userId }) });
        return toMember(row);
      } catch (err) {
        if (isRecordNotFound(err)) throw MEMBER_NOT_FOUND();
        throw err;
      }
    });
  }

  async removeMember(scope: WorkspaceScope, userId: string, audit: AuditLogEntry): Promise<void> {
    await this.withOwnerLock(scope, async (tx) => {
      const { count } = await tx.workspaceMember.deleteMany({ where: { workspaceId: scope.workspaceId, userId } });
      if (count === 0) throw MEMBER_NOT_FOUND();
      await tx.auditLog.create({ data: auditData({ ...audit, workspaceId: scope.workspaceId, entityId: userId }) });
    });
  }

  /**
   * Serialises owner-affecting changes per workspace: locks the current OWNER rows, applies the change,
   * then verifies at least one OWNER remains (rolling back otherwise).
   */
  private withOwnerLock<T>(scope: WorkspaceScope, fn: (tx: Tx) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(async (tx: Tx) => {
      await tx.$queryRaw`SELECT user_id FROM workspace_members WHERE workspace_id = ${scope.workspaceId}::uuid AND role = 'OWNER' FOR UPDATE`;
      const result = await fn(tx);
      const owners = await tx.workspaceMember.count({ where: { workspaceId: scope.workspaceId, role: "OWNER" } });
      if (owners === 0) throw LAST_OWNER();
      return result;
    });
  }
}

const memberSelect = {
  userId: true,
  role: true,
  createdAt: true,
  user: { select: { email: true, displayName: true } },
} as const;

function toMember(row: { userId: string; role: WorkspaceRole; createdAt: Date; user: { email: string; displayName: string } }): WorkspaceMemberRecord {
  return { userId: row.userId, role: row.role, createdAt: row.createdAt, email: row.user.email, displayName: row.user.displayName };
}

@Injectable()
export class PrismaAuditLogRepository extends AuditLogRepository {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {
    super();
  }

  async insert(entry: AuditLogEntry): Promise<void> {
    await this.prisma.auditLog.create({ data: auditData(entry), select: { id: true } });
  }

  async listForWorkspace(scope: WorkspaceScope, page: { skip: number; take: number }): Promise<Page<AuditLogRecord>> {
    const where = { workspaceId: scope.workspaceId };
    const [rows, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: page.skip, take: page.take }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { items: rows.map((r) => ({ ...r, metadata: isJsonObject(r.metadata) ? r.metadata : null })), total };
  }
}
