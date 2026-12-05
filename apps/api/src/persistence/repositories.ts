import type { WorkspaceRole } from "@nexus/shared";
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
} from "./records";
import type { WorkspaceScope } from "../workspaces/workspace-scope";

/*
 * Repository ports. Abstract classes double as NestJS injection tokens.
 * Implementations: src/infrastructure/prisma (production) and test/support/in-memory (tests).
 * Contract notes that implementations MUST honour are written on each method.
 */

export interface NewRefreshToken {
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  userAgent?: string | null;
  ipAddress?: string | null;
}

export interface RegistrationInput {
  email: string;
  passwordHash: string;
  displayName: string;
  organizationName: string;
  organizationSlug: string;
  workspaceName: string;
  workspaceSlug: string;
  audit: Omit<AuditLogEntry, "organizationId" | "workspaceId" | "actorUserId" | "entityId">;
}

export interface RegistrationResult {
  user: UserRecord;
  organization: OrganizationRecord;
  workspace: WorkspaceRecord;
}

export abstract class UserRepository {
  abstract findByEmail(email: string): Promise<UserRecord | null>;
  abstract findById(id: string): Promise<UserRecord | null>;
  /**
   * Atomically creates user + organization (OWNER) + workspace (OWNER) + audit entry.
   * Throws ConflictError("EMAIL_TAKEN") on duplicate email and ConflictError("ORGANIZATION_SLUG_TAKEN")
   * on duplicate organization slug.
   */
  abstract register(input: RegistrationInput): Promise<RegistrationResult>;
  abstract recordLogin(userId: string, at: Date): Promise<void>;
}

export abstract class RefreshTokenRepository {
  abstract create(token: NewRefreshToken): Promise<RefreshTokenRecord>;
  abstract findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Atomically revokes `currentId` (reason ROTATED) **only if it is not already revoked** and inserts
   * `next` linked via replacedById. Returns null if the current token had already been revoked
   * (a concurrent rotation won), in which case nothing is written.
   */
  abstract rotate(currentId: string, next: NewRefreshToken, at: Date): Promise<RefreshTokenRecord | null>;
  /** Revokes every non-revoked token in the family. Returns number of tokens revoked. */
  abstract revokeFamily(familyId: string, reason: RevocationReason, at: Date): Promise<number>;
}

export abstract class WorkspaceRepository {
  abstract listForUser(userId: string): Promise<WorkspaceWithRole[]>;
  abstract findMembership(workspaceId: string, userId: string): Promise<WorkspaceWithRole | null>;
  abstract findOrganizationRole(organizationId: string, userId: string): Promise<OrganizationRole | null>;
  /** Creates a workspace and makes `ownerUserId` its OWNER. ConflictError("WORKSPACE_SLUG_TAKEN") on duplicate slug. */
  abstract create(
    input: { organizationId: string; name: string; slug: string; ownerUserId: string },
    audit: AuditLogEntry,
  ): Promise<WorkspaceRecord>;
  abstract listMembers(scope: WorkspaceScope, page: { skip: number; take: number }): Promise<Page<WorkspaceMemberRecord>>;
  abstract findMember(scope: WorkspaceScope, userId: string): Promise<WorkspaceMemberRecord | null>;
  /*
   * Membership mutations write their audit entry in the same transaction (entityId/workspaceId are
   * filled in by the implementation).
   */
  /** ConflictError("ALREADY_MEMBER") if the user is already a member. */
  abstract addMember(
    scope: WorkspaceScope,
    userId: string,
    role: WorkspaceRole,
    audit: AuditLogEntry,
  ): Promise<WorkspaceMemberRecord>;
  /**
   * Changes a member's role. Must serialise against concurrent owner changes and throw
   * ConflictError("LAST_OWNER") if the workspace would be left without an OWNER.
   */
  abstract updateMemberRole(
    scope: WorkspaceScope,
    userId: string,
    role: WorkspaceRole,
    audit: AuditLogEntry,
  ): Promise<WorkspaceMemberRecord>;
  /** Same LAST_OWNER guarantee as updateMemberRole. NotFoundError("MEMBER_NOT_FOUND") if absent. */
  abstract removeMember(scope: WorkspaceScope, userId: string, audit: AuditLogEntry): Promise<void>;
}

export abstract class AuditLogRepository {
  abstract insert(entry: AuditLogEntry): Promise<void>;
  abstract listForWorkspace(scope: WorkspaceScope, page: { skip: number; take: number }): Promise<Page<AuditLogRecord>>;
}

export abstract class DatabaseHealthProbe {
  /** Resolves if the database answers a trivial query; rejects otherwise. */
  abstract ping(): Promise<void>;
}

export type { OrganizationRecord };
