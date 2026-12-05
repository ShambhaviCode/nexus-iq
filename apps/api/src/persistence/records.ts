import type { WorkspaceRole } from "@nexus/shared";

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type OrganizationRole = "OWNER" | "ADMIN" | "MEMBER";
export type RevocationReason = "ROTATED" | "LOGOUT" | "REUSE_DETECTED" | "PASSWORD_CHANGED";

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string;
  disabledAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revocationReason: RevocationReason | null;
  replacedById: string | null;
  createdAt: Date;
}

export interface OrganizationRecord {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
}

export interface WorkspaceRecord {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  createdAt: Date;
}

export interface WorkspaceWithRole extends WorkspaceRecord {
  role: WorkspaceRole;
}

export interface WorkspaceMemberRecord {
  userId: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  createdAt: Date;
}

export interface AuditLogEntry {
  organizationId?: string | null;
  workspaceId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metadata?: JsonObject | null;
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

export interface AuditLogRecord extends AuditLogEntry {
  id: string;
  createdAt: Date;
}

export interface Page<T> {
  items: T[];
  total: number;
}
