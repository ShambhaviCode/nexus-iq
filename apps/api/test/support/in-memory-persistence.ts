import { randomUUID } from "node:crypto";
import { Global, Module } from "@nestjs/common";
import type { WorkspaceRole } from "@nexus/shared";
import { ConflictError, NotFoundError } from "../../src/common/errors/app-error";
import type {
  AuditLogEntry,
  AuditLogRecord,
  OrganizationRecord,
  OrganizationRole,
  Page,
  RefreshTokenRecord,
  RevocationReason,
  UserRecord,
  WorkspaceMemberRecord,
  WorkspaceRecord,
  WorkspaceWithRole,
} from "../../src/persistence/records";
import {
  AuditLogRepository,
  DatabaseHealthProbe,
  type NewRefreshToken,
  RefreshTokenRepository,
  type RegistrationInput,
  type RegistrationResult,
  UserRepository,
  WorkspaceRepository,
} from "../../src/persistence/repositories";
import type { WorkspaceScope } from "../../src/workspaces/workspace-scope";

/**
 * Test double implementing the repository contracts with the same uniqueness, atomicity and
 * last-owner guarantees as the Prisma implementation. Used where Postgres+Prisma is unavailable;
 * CI runs the same e2e suites against Prisma (TEST_PERSISTENCE=prisma).
 */
export class InMemoryStore {
  users = new Map<string, UserRecord>();
  tokens = new Map<string, RefreshTokenRecord>();
  orgs = new Map<string, OrganizationRecord>();
  orgMembers: { organizationId: string; userId: string; role: OrganizationRole }[] = [];
  workspaces = new Map<string, WorkspaceRecord>();
  members: { workspaceId: string; userId: string; role: WorkspaceRole; createdAt: Date }[] = [];
  audit: AuditLogRecord[] = [];

  reset(): void {
    this.users.clear();
    this.tokens.clear();
    this.orgs.clear();
    this.orgMembers = [];
    this.workspaces.clear();
    this.members = [];
    this.audit = [];
  }

  appendAudit(entry: AuditLogEntry): void {
    this.audit.push({ ...entry, id: randomUUID(), createdAt: new Date() });
  }
}

const STORE = Symbol("InMemoryStore");

class MemUsers extends UserRepository {
  constructor(private readonly s: InMemoryStore) {
    super();
  }
  async findByEmail(email: string) {
    return [...this.s.users.values()].find((u) => u.email === email.toLowerCase()) ?? null;
  }
  async findById(id: string) {
    return this.s.users.get(id) ?? null;
  }
  async register(input: RegistrationInput): Promise<RegistrationResult> {
    // Validate every constraint before mutating anything (atomicity).
    if (await this.findByEmail(input.email)) throw new ConflictError("EMAIL_TAKEN", "An account with this email already exists");
    if ([...this.s.orgs.values()].some((o) => o.slug === input.organizationSlug)) {
      throw new ConflictError("ORGANIZATION_SLUG_TAKEN", "Organization identifier taken");
    }
    const now = new Date();
    const user: UserRecord = {
      id: randomUUID(),
      email: input.email.toLowerCase(),
      passwordHash: input.passwordHash,
      displayName: input.displayName,
      disabledAt: null,
      lastLoginAt: null,
      createdAt: now,
    };
    const organization: OrganizationRecord = { id: randomUUID(), name: input.organizationName, slug: input.organizationSlug, createdAt: now };
    const workspace: WorkspaceRecord = {
      id: randomUUID(),
      organizationId: organization.id,
      name: input.workspaceName,
      slug: input.workspaceSlug,
      createdAt: now,
    };
    this.s.users.set(user.id, user);
    this.s.orgs.set(organization.id, organization);
    this.s.orgMembers.push({ organizationId: organization.id, userId: user.id, role: "OWNER" });
    this.s.workspaces.set(workspace.id, workspace);
    this.s.members.push({ workspaceId: workspace.id, userId: user.id, role: "OWNER", createdAt: now });
    this.s.appendAudit({ ...input.audit, organizationId: organization.id, workspaceId: workspace.id, actorUserId: user.id, entityId: user.id });
    return { user, organization, workspace };
  }
  async recordLogin(userId: string, at: Date) {
    const u = this.s.users.get(userId);
    if (u) u.lastLoginAt = at;
  }
}

class MemTokens extends RefreshTokenRepository {
  constructor(private readonly s: InMemoryStore) {
    super();
  }
  async create(t: NewRefreshToken): Promise<RefreshTokenRecord> {
    return this.insert(t);
  }
  /** Synchronous so that rotate() is atomic with respect to other requests (mirrors the DB transaction). */
  private insert(t: NewRefreshToken): RefreshTokenRecord {
    if ([...this.s.tokens.values()].some((x) => x.tokenHash === t.tokenHash)) throw new ConflictError();
    const rec: RefreshTokenRecord = {
      id: randomUUID(),
      userId: t.userId,
      familyId: t.familyId,
      tokenHash: t.tokenHash,
      expiresAt: t.expiresAt,
      revokedAt: null,
      revocationReason: null,
      replacedById: null,
      createdAt: new Date(),
    };
    this.s.tokens.set(rec.id, rec);
    return { ...rec };
  }
  async findByHash(hash: string) {
    const t = [...this.s.tokens.values()].find((x) => x.tokenHash === hash);
    return t ? { ...t } : null;
  }
  async rotate(currentId: string, next: NewRefreshToken, at: Date) {
    const current = this.s.tokens.get(currentId);
    if (!current || current.revokedAt) return null;
    const created = this.insert(next);
    Object.assign(current, { revokedAt: at, revocationReason: "ROTATED", replacedById: created.id });
    return created;
  }
  async revokeFamily(familyId: string, reason: RevocationReason, at: Date) {
    let n = 0;
    for (const t of this.s.tokens.values()) {
      if (t.familyId === familyId && !t.revokedAt) {
        t.revokedAt = at;
        t.revocationReason = reason;
        n++;
      }
    }
    return n;
  }
}

class MemWorkspaces extends WorkspaceRepository {
  constructor(private readonly s: InMemoryStore) {
    super();
  }
  private withRole(workspaceId: string, role: WorkspaceRole): WorkspaceWithRole {
    const ws = this.s.workspaces.get(workspaceId);
    if (!ws) throw new Error("dangling membership");
    return { ...ws, role };
  }
  private toMember(m: { userId: string; role: WorkspaceRole; createdAt: Date }): WorkspaceMemberRecord {
    const u = this.s.users.get(m.userId);
    if (!u) throw new Error("dangling user");
    return { userId: m.userId, role: m.role, createdAt: m.createdAt, email: u.email, displayName: u.displayName };
  }
  async listForUser(userId: string) {
    return this.s.members
      .filter((m) => m.userId === userId)
      .map((m) => this.withRole(m.workspaceId, m.role))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async findMembership(workspaceId: string, userId: string) {
    const m = this.s.members.find((x) => x.workspaceId === workspaceId && x.userId === userId);
    return m ? this.withRole(workspaceId, m.role) : null;
  }
  async findOrganizationRole(organizationId: string, userId: string) {
    return this.s.orgMembers.find((m) => m.organizationId === organizationId && m.userId === userId)?.role ?? null;
  }
  async create(input: { organizationId: string; name: string; slug: string; ownerUserId: string }, audit: AuditLogEntry) {
    if ([...this.s.workspaces.values()].some((w) => w.organizationId === input.organizationId && w.slug === input.slug)) {
      throw new ConflictError("WORKSPACE_SLUG_TAKEN", "A workspace with this slug already exists");
    }
    const ws: WorkspaceRecord = { id: randomUUID(), organizationId: input.organizationId, name: input.name, slug: input.slug, createdAt: new Date() };
    this.s.workspaces.set(ws.id, ws);
    this.s.members.push({ workspaceId: ws.id, userId: input.ownerUserId, role: "OWNER", createdAt: new Date() });
    this.s.appendAudit({ ...audit, workspaceId: ws.id, entityId: ws.id });
    return ws;
  }
  async listMembers(scope: WorkspaceScope, page: { skip: number; take: number }): Promise<Page<WorkspaceMemberRecord>> {
    const all = this.s.members.filter((m) => m.workspaceId === scope.workspaceId);
    return { items: all.slice(page.skip, page.skip + page.take).map((m) => this.toMember(m)), total: all.length };
  }
  async findMember(scope: WorkspaceScope, userId: string) {
    const m = this.s.members.find((x) => x.workspaceId === scope.workspaceId && x.userId === userId);
    return m ? this.toMember(m) : null;
  }
  async addMember(scope: WorkspaceScope, userId: string, role: WorkspaceRole, audit: AuditLogEntry) {
    if (this.s.members.some((x) => x.workspaceId === scope.workspaceId && x.userId === userId)) {
      throw new ConflictError("ALREADY_MEMBER", "User is already a member of this workspace");
    }
    const m = { workspaceId: scope.workspaceId, userId, role, createdAt: new Date() };
    this.s.members.push(m);
    this.s.appendAudit({ ...audit, workspaceId: scope.workspaceId, entityId: userId });
    return this.toMember(m);
  }
  private assertOwnerRemains(workspaceId: string, change: (m: { userId: string; role: WorkspaceRole }) => WorkspaceRole | null) {
    const owners = this.s.members.filter((m) => m.workspaceId === workspaceId).map(change).filter((r) => r === "OWNER");
    if (owners.length === 0) throw new ConflictError("LAST_OWNER", "A workspace must keep at least one owner");
  }
  async updateMemberRole(scope: WorkspaceScope, userId: string, role: WorkspaceRole, audit: AuditLogEntry) {
    const m = this.s.members.find((x) => x.workspaceId === scope.workspaceId && x.userId === userId);
    if (!m) throw new NotFoundError("MEMBER_NOT_FOUND", "Member not found");
    this.assertOwnerRemains(scope.workspaceId, (x) => (x.userId === userId ? role : x.role));
    m.role = role;
    this.s.appendAudit({ ...audit, workspaceId: scope.workspaceId, entityId: userId });
    return this.toMember(m);
  }
  async removeMember(scope: WorkspaceScope, userId: string, audit: AuditLogEntry) {
    const idx = this.s.members.findIndex((x) => x.workspaceId === scope.workspaceId && x.userId === userId);
    if (idx < 0) throw new NotFoundError("MEMBER_NOT_FOUND", "Member not found");
    this.assertOwnerRemains(scope.workspaceId, (x) => (x.userId === userId ? null : x.role));
    this.s.members.splice(idx, 1);
    this.s.appendAudit({ ...audit, workspaceId: scope.workspaceId, entityId: userId });
  }
}

class MemAudit extends AuditLogRepository {
  constructor(private readonly s: InMemoryStore) {
    super();
  }
  async insert(entry: AuditLogEntry) {
    this.s.appendAudit(entry);
  }
  async listForWorkspace(scope: WorkspaceScope, page: { skip: number; take: number }) {
    const all = this.s.audit.filter((a) => a.workspaceId === scope.workspaceId).reverse();
    return { items: all.slice(page.skip, page.skip + page.take), total: all.length };
  }
}

class MemHealth extends DatabaseHealthProbe {
  async ping() {}
}

export function createInMemoryPersistenceModule(store: InMemoryStore) {
  @Global()
  @Module({
    providers: [
      { provide: STORE, useValue: store },
      { provide: UserRepository, useFactory: (s: InMemoryStore) => new MemUsers(s), inject: [STORE] },
      { provide: RefreshTokenRepository, useFactory: (s: InMemoryStore) => new MemTokens(s), inject: [STORE] },
      { provide: WorkspaceRepository, useFactory: (s: InMemoryStore) => new MemWorkspaces(s), inject: [STORE] },
      { provide: AuditLogRepository, useFactory: (s: InMemoryStore) => new MemAudit(s), inject: [STORE] },
      { provide: DatabaseHealthProbe, useClass: MemHealth },
    ],
    exports: [UserRepository, RefreshTokenRepository, WorkspaceRepository, AuditLogRepository, DatabaseHealthProbe],
  })
  class InMemoryPersistenceModule {}
  return InMemoryPersistenceModule;
}
