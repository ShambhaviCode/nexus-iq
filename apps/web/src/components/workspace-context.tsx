"use client";
import type { WorkspaceDto, WorkspaceRole } from "@nexus/shared";
import { WORKSPACE_ROLE_RANK } from "@nexus/shared";
import { createContext, useContext } from "react";

const Ctx = createContext<WorkspaceDto | null>(null);
export const WorkspaceProvider = Ctx.Provider;

export function useCurrentWorkspace(): WorkspaceDto {
  const ws = useContext(Ctx);
  if (!ws) throw new Error("useCurrentWorkspace must be used inside a workspace route");
  return ws;
}

/** UI affordance only — the API enforces the same rule on every request. */
export function useCan(minimum: WorkspaceRole): boolean {
  return WORKSPACE_ROLE_RANK[useCurrentWorkspace().role] >= WORKSPACE_ROLE_RANK[minimum];
}
