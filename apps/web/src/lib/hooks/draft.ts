"use client";
import type { SaveDraftScenarioRequest } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints } from "@/lib/api/endpoints";
import { qk } from "./queries";

export const useDraftScenarios = (workspaceId: string) =>
  useQuery({ queryKey: qk.drafts(workspaceId), queryFn: () => endpoints.drafts.list(workspaceId) });

export const useDraftCompare = (workspaceId: string, a: string | undefined, b: string | undefined) =>
  useQuery({
    queryKey: qk.draftCompare(workspaceId, a ?? "", b ?? ""),
    queryFn: () => endpoints.drafts.compare(workspaceId, a ?? "", b ?? ""),
    enabled: !!a && !!b && a !== b,
  });

export function useSaveDraftScenario(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: SaveDraftScenarioRequest }) =>
      id ? endpoints.drafts.update(workspaceId, id, body) : endpoints.drafts.create(workspaceId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.drafts(workspaceId) }),
  });
}

export function useDeleteDraftScenario(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => endpoints.drafts.remove(workspaceId, id),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.drafts(workspaceId) }),
  });
}
