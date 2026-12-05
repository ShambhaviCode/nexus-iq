"use client";
import type { AddWorkspaceMemberRequest, WorkspaceRole } from "@nexus/shared";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints } from "@/lib/api/endpoints";
import { qk } from "./queries";

export const useMembers = (ws: string) => useQuery({ queryKey: qk.members(ws), queryFn: () => endpoints.workspaces.members(ws) });

export const useAuditLogs = (ws: string, page: number, enabled: boolean) =>
  useQuery({ queryKey: qk.audit(ws, page), queryFn: () => endpoints.workspaces.auditLogs(ws, page), enabled, placeholderData: keepPreviousData });

function useMembersMutation<TVars, TData>(ws: string, fn: (vars: TVars) => Promise<TData>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: qk.members(ws) }), qc.invalidateQueries({ queryKey: ["ws", ws, "audit"] })]),
  });
}

export const useAddMember = (ws: string) => useMembersMutation(ws, (body: AddWorkspaceMemberRequest) => endpoints.workspaces.addMember(ws, body));
export const useUpdateMember = (ws: string) =>
  useMembersMutation(ws, ({ userId, role }: { userId: string; role: WorkspaceRole }) => endpoints.workspaces.updateMember(ws, userId, role));
export const useRemoveMember = (ws: string) => useMembersMutation(ws, (userId: string) => endpoints.workspaces.removeMember(ws, userId));
