"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { type AnalysisWindow, endpoints } from "@/lib/api/endpoints";

/** Query keys are namespaced by workspace so switching workspaces never shows another tenant's cache. */
export const qk = {
  me: ["me"] as const,
  workspaces: ["workspaces"] as const,
  ws: (id: string) => ["ws", id] as const,
  overview: (id: string) => ["ws", id, "overview"] as const,
  teams: (id: string) => ["ws", id, "teams"] as const,
  team: (id: string, teamId: string) => ["ws", id, "team", teamId] as const,
  player: (id: string, playerId: string) => ["ws", id, "player", playerId] as const,
  matches: (id: string, q: object) => ["ws", id, "matches", q] as const,
  match: (id: string, matchId: string) => ["ws", id, "match", matchId] as const,
  scouting: (id: string, teamId: string, w: AnalysisWindow) => ["ws", id, "scouting", teamId, w] as const,
  macro: (id: string, teamId: string, w: AnalysisWindow) => ["ws", id, "macro", teamId, w] as const,
  compare: (id: string, a: string, b: string, w: AnalysisWindow) => ["ws", id, "compare", a, b, w] as const,
  imports: (id: string) => ["ws", id, "imports"] as const,
  importIssues: (id: string, importId: string, page: number) => ["ws", id, "imports", importId, "issues", page] as const,
  providers: (id: string) => ["ws", id, "providers"] as const,
  drafts: (id: string) => ["ws", id, "drafts"] as const,
  draftCompare: (id: string, a: string, b: string) => ["ws", id, "drafts", "compare", a, b] as const,
  aiStatus: (id: string) => ["ws", id, "ai-status"] as const,
  aiQueries: (id: string) => ["ws", id, "ai-queries"] as const,
  reports: (id: string) => ["ws", id, "reports"] as const,
  report: (id: string, reportId: string) => ["ws", id, "report", reportId] as const,
  members: (id: string) => ["ws", id, "members"] as const,
  audit: (id: string, page: number) => ["ws", id, "audit", page] as const,
  catalog: ["catalog"] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: endpoints.auth.me, retry: false, staleTime: 60_000 });
export const useWorkspaces = () => useQuery({ queryKey: qk.workspaces, queryFn: endpoints.workspaces.list });
export const useWorkspace = (id: string) => useQuery({ queryKey: qk.ws(id), queryFn: () => endpoints.workspaces.get(id) });
export const useOverview = (id: string) => useQuery({ queryKey: qk.overview(id), queryFn: () => endpoints.data.overview(id) });
export const useTeams = (id: string) => useQuery({ queryKey: qk.teams(id), queryFn: () => endpoints.data.teams(id) });
export const useTeam = (id: string, teamId: string) => useQuery({ queryKey: qk.team(id, teamId), queryFn: () => endpoints.data.team(id, teamId) });
export const usePlayer = (id: string, playerId: string) => useQuery({ queryKey: qk.player(id, playerId), queryFn: () => endpoints.data.player(id, playerId) });
export const useMatches = (id: string, q: { teamId?: string; patch?: string; page?: number; pageSize?: number }) =>
  useQuery({ queryKey: qk.matches(id, q), queryFn: () => endpoints.data.matches(id, q), placeholderData: keepPreviousData });
export const useMatch = (id: string, matchId: string) => useQuery({ queryKey: qk.match(id, matchId), queryFn: () => endpoints.data.match(id, matchId) });
export const useScouting = (id: string, teamId: string | undefined, w: AnalysisWindow) =>
  useQuery({ queryKey: qk.scouting(id, teamId ?? "", w), queryFn: () => endpoints.analytics.scouting(id, teamId ?? "", w), enabled: !!teamId, placeholderData: keepPreviousData });
export const useMacro = (id: string, teamId: string | undefined, w: AnalysisWindow) =>
  useQuery({ queryKey: qk.macro(id, teamId ?? "", w), queryFn: () => endpoints.analytics.macro(id, teamId ?? "", w), enabled: !!teamId, placeholderData: keepPreviousData });
export const useCompare = (id: string, a: string | undefined, b: string | undefined, w: AnalysisWindow) =>
  useQuery({ queryKey: qk.compare(id, a ?? "", b ?? "", w), queryFn: () => endpoints.analytics.compare(id, a ?? "", b ?? "", w), enabled: !!a && !!b && a !== b });
export const useCatalog = () => useQuery({ queryKey: qk.catalog, queryFn: endpoints.analytics.catalog, staleTime: Infinity });
