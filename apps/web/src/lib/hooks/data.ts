"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { isActiveImport } from "@/components/data/file-validation";
import { endpoints } from "@/lib/api/endpoints";
import { qk } from "./queries";

export const useProviders = (ws: string) => useQuery({ queryKey: qk.providers(ws), queryFn: () => endpoints.imports.providers(ws), staleTime: 60_000 });

/**
 * Import list that polls while any batch is queued or processing. When a batch leaves the active state,
 * every cached read model of the workspace (teams, matches, overview, analytics) is invalidated.
 */
export function useImports(ws: string) {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: qk.imports(ws),
    queryFn: () => endpoints.imports.list(ws),
    refetchInterval: (q) => (q.state.data?.items.some((b) => isActiveImport(b.status)) ? 1500 : false),
  });
  const active = useRef<Set<string>>(new Set());
  const items = query.data?.items;
  useEffect(() => {
    if (!items) return;
    const nowActive = new Set(items.filter((b) => isActiveImport(b.status)).map((b) => b.id));
    const finished = [...active.current].some((id) => !nowActive.has(id));
    active.current = nowActive;
    if (finished) void qc.invalidateQueries({ queryKey: ["ws", ws], predicate: (q) => q.queryKey[2] !== "imports" });
  }, [items, qc, ws]);
  return query;
}

export const useImportIssues = (ws: string, importId: string, page: number) =>
  useQuery({ queryKey: qk.importIssues(ws, importId, page), queryFn: () => endpoints.imports.issues(ws, importId, page) });

export function useUploadImport(ws: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (file: File) => endpoints.imports.upload(ws, file), onSuccess: () => qc.invalidateQueries({ queryKey: qk.imports(ws) }) });
}

export function useLoadDemo(ws: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: () => endpoints.imports.loadDemo(ws), onSuccess: () => qc.invalidateQueries({ queryKey: qk.imports(ws) }) });
}

export function useLoadGrid(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { team?: string; event?: string; limit: number }) => endpoints.imports.loadGrid(ws, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.imports(ws) }),
  });
}

export function useGridStatus(ws: string, enabled: boolean) {
  return useQuery({ queryKey: [...qk.imports(ws), "grid-status"], queryFn: () => endpoints.imports.gridStatus(ws), enabled, staleTime: 60_000 });
}

export function useRetryImport(ws: string) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (importId: string) => endpoints.imports.retry(ws, importId), onSuccess: () => qc.invalidateQueries({ queryKey: qk.imports(ws) }) });
}
