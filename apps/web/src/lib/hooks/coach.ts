"use client";
import type { AskIntelligenceRequest } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints } from "@/lib/api/endpoints";
import { qk } from "./queries";

export const useAiStatus = (workspaceId: string) =>
  useQuery({ queryKey: qk.aiStatus(workspaceId), queryFn: () => endpoints.intelligence.status(workspaceId), staleTime: 60_000 });

export const useAiQueries = (workspaceId: string) =>
  useQuery({ queryKey: qk.aiQueries(workspaceId), queryFn: () => endpoints.intelligence.list(workspaceId) });

export function useAskCoach(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: AskIntelligenceRequest) => endpoints.intelligence.ask(workspaceId, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.aiQueries(workspaceId) }),
  });
}
