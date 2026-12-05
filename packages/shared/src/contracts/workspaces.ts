import { z } from "zod";
import { emailSchema } from "./auth";
import { slugSchema } from "./common";

export const WORKSPACE_ROLES = ["OWNER", "ADMIN", "ANALYST", "COACH", "VIEWER"] as const;
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

/** Higher number = more privilege. Used for "at least" checks. */
export const WORKSPACE_ROLE_RANK: Record<WorkspaceRole, number> = {
  VIEWER: 10,
  COACH: 20,
  ANALYST: 30,
  ADMIN: 40,
  OWNER: 50,
};

export function hasAtLeastRole(actual: WorkspaceRole, required: WorkspaceRole): boolean {
  return WORKSPACE_ROLE_RANK[actual] >= WORKSPACE_ROLE_RANK[required];
}

export const workspaceSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  name: z.string(),
  slug: z.string(),
  role: workspaceRoleSchema,
  createdAt: z.iso.datetime(),
});
export type WorkspaceDto = z.infer<typeof workspaceSchema>;

export const createWorkspaceRequestSchema = z.object({
  organizationId: z.uuid(),
  name: z.string().trim().min(2).max(120),
  slug: slugSchema,
});
export type CreateWorkspaceRequest = z.infer<typeof createWorkspaceRequestSchema>;

export const workspaceMemberSchema = z.object({
  userId: z.uuid(),
  email: z.string(),
  displayName: z.string(),
  role: workspaceRoleSchema,
  createdAt: z.iso.datetime(),
});
export type WorkspaceMemberDto = z.infer<typeof workspaceMemberSchema>;

export const addWorkspaceMemberRequestSchema = z.object({
  email: emailSchema,
  role: workspaceRoleSchema,
});
export type AddWorkspaceMemberRequest = z.infer<typeof addWorkspaceMemberRequestSchema>;

export const updateWorkspaceMemberRequestSchema = z.object({ role: workspaceRoleSchema });
export type UpdateWorkspaceMemberRequest = z.infer<typeof updateWorkspaceMemberRequestSchema>;

export const auditLogSchema = z.object({
  id: z.uuid(),
  action: z.string(),
  actorUserId: z.uuid().nullable(),
  entityType: z.string(),
  entityId: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).nullable(),
  requestId: z.string().nullable(),
  createdAt: z.iso.datetime(),
});
export type AuditLogDto = z.infer<typeof auditLogSchema>;
