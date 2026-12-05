import type { WorkspaceDto, WorkspaceMemberDto } from "@nexus/shared";
import type { AuditLogRecord, WorkspaceMemberRecord, WorkspaceWithRole } from "../persistence/records";

export const toWorkspaceDto = (w: WorkspaceWithRole): WorkspaceDto => ({
  id: w.id,
  organizationId: w.organizationId,
  name: w.name,
  slug: w.slug,
  role: w.role,
  createdAt: w.createdAt.toISOString(),
});

export const toMemberDto = (m: WorkspaceMemberRecord): WorkspaceMemberDto => ({
  userId: m.userId,
  email: m.email,
  displayName: m.displayName,
  role: m.role,
  createdAt: m.createdAt.toISOString(),
});

export const toAuditLogDto = (a: AuditLogRecord) => ({
  id: a.id,
  action: a.action,
  actorUserId: a.actorUserId ?? null,
  entityType: a.entityType,
  entityId: a.entityId ?? null,
  metadata: a.metadata ?? null,
  requestId: a.requestId ?? null,
  createdAt: a.createdAt.toISOString(),
});
