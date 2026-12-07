import {
  addWorkspaceMemberRequestSchema,
  auditLogSchema,
  dataProviderSchema,
  dataQualityIssueSchema,
  draftScenarioSchema,
  gridStatusSchema,
  importBatchSchema,
  intelligenceQuerySchema,
  intelligenceStatusSchema,
  matchDetailSchema,
  matchListItemSchema,
  metricDefinitionSchema,
  paginatedSchema,
  playerDetailSchema,
  playerSummarySchema,
  reportListItemSchema,
  reportSchema,
  sessionResponseSchema,
  teamComparisonSchema,
  teamDetailSchema,
  teamMacroReportSchema,
  teamScoutingReportSchema,
  teamSummarySchema,
  userSchema,
  workspaceMemberSchema,
  workspaceOverviewSchema,
  workspaceSchema,
  type AddWorkspaceMemberRequest,
  type AskIntelligenceRequest,
  type CreateReportRequest,
  type CreateWorkspaceRequest,
  type LoginRequest,
  type RegisterRequest,
  type SaveDraftScenarioRequest,
  type WorkspaceRole,
} from "@nexus/shared";
import { z } from "zod";
import { api, querystring } from "./client";

export interface AnalysisWindow {
  patches?: string[];
  lastN?: number;
}

const ws = (workspaceId: string) => `/v1/workspaces/${workspaceId}`;

/** Draft comparison is computed by @nexus/draft-engine on the server; only the parts the UI renders are validated. */
const draftComparisonSchema = z.object({
  labels: z.object({ a: z.string(), b: z.string() }),
  sharedPicks: z.array(z.string()),
  picksOnlyInA: z.array(z.string()),
  picksOnlyInB: z.array(z.string()),
  sharedBans: z.array(z.string()),
  bansOnlyInA: z.array(z.string()),
  bansOnlyInB: z.array(z.string()),
  identicalSteps: z.number(),
  diffSummary: z.array(z.string()),
  steps: z.array(z.object({ step: z.number(), side: z.string().nullable(), action: z.string().nullable(), a: z.string().nullable(), b: z.string().nullable(), same: z.boolean() })),
});
export type DraftComparisonDto = z.infer<typeof draftComparisonSchema>;

export const endpoints = {
  auth: {
    register: (body: RegisterRequest) => api.post("/v1/auth/register", body, sessionResponseSchema, true),
    login: (body: LoginRequest) => api.post("/v1/auth/login", body, sessionResponseSchema, true),
    logout: () => api.send("POST", "/v1/auth/logout", {}, true),
    me: () => api.get("/v1/auth/me", userSchema),
  },
  workspaces: {
    list: () => api.get("/v1/workspaces", z.array(workspaceSchema)),
    get: (id: string) => api.get(ws(id), workspaceSchema),
    create: (body: CreateWorkspaceRequest) => api.post("/v1/workspaces", body, workspaceSchema),
    members: (id: string) => api.get(`${ws(id)}/members?pageSize=100`, paginatedSchema(workspaceMemberSchema)),
    addMember: (id: string, body: AddWorkspaceMemberRequest) => api.post(`${ws(id)}/members`, addWorkspaceMemberRequestSchema.parse(body), workspaceMemberSchema),
    updateMember: (id: string, userId: string, role: WorkspaceRole) => api.patch(`${ws(id)}/members/${userId}`, { role }, workspaceMemberSchema),
    removeMember: (id: string, userId: string) => api.send("DELETE", `${ws(id)}/members/${userId}`),
    auditLogs: (id: string, page: number) => api.get(`${ws(id)}/audit-logs${querystring({ page, pageSize: 25 })}`, paginatedSchema(auditLogSchema)),
  },
  data: {
    overview: (id: string) => api.get(`${ws(id)}/overview`, workspaceOverviewSchema),
    teams: (id: string) => api.get(`${ws(id)}/teams`, z.array(teamSummarySchema)),
    team: (id: string, teamId: string) => api.get(`${ws(id)}/teams/${teamId}`, teamDetailSchema),
    players: (id: string, teamId?: string) => api.get(`${ws(id)}/players${querystring({ teamId })}`, z.array(playerSummarySchema)),
    player: (id: string, playerId: string) => api.get(`${ws(id)}/players/${playerId}`, playerDetailSchema),
    matches: (id: string, q: { teamId?: string; patch?: string; page?: number; pageSize?: number }) =>
      api.get(`${ws(id)}/matches${querystring(q)}`, paginatedSchema(matchListItemSchema)),
    match: (id: string, matchId: string) => api.get(`${ws(id)}/matches/${matchId}`, matchDetailSchema),
  },
  analytics: {
    catalog: () => api.get("/v1/analytics/metrics", z.array(metricDefinitionSchema)),
    scouting: (id: string, teamId: string, w: AnalysisWindow = {}) => api.get(`${ws(id)}/teams/${teamId}/scouting${querystring({ patches: w.patches, lastN: w.lastN })}`, teamScoutingReportSchema),
    macro: (id: string, teamId: string, w: AnalysisWindow = {}) => api.get(`${ws(id)}/teams/${teamId}/macro${querystring({ patches: w.patches, lastN: w.lastN })}`, teamMacroReportSchema),
    compare: (id: string, teamA: string, teamB: string, w: AnalysisWindow = {}) =>
      api.get(`${ws(id)}/compare${querystring({ teamA, teamB, patches: w.patches, lastN: w.lastN })}`, teamComparisonSchema),
  },
  imports: {
    providers: (id: string) => api.get(`${ws(id)}/data-providers`, z.array(dataProviderSchema)),
    list: (id: string) => api.get(`${ws(id)}/imports?pageSize=50`, paginatedSchema(importBatchSchema)),
    get: (id: string, importId: string) => api.get(`${ws(id)}/imports/${importId}`, importBatchSchema),
    issues: (id: string, importId: string, page: number) => api.get(`${ws(id)}/imports/${importId}/issues${querystring({ page, pageSize: 50 })}`, paginatedSchema(dataQualityIssueSchema)),
    upload: (id: string, file: File) => {
      const form = new FormData();
      form.append("file", file);
      return api.upload(`${ws(id)}/imports`, form, importBatchSchema);
    },
    loadDemo: (id: string) => api.post(`${ws(id)}/imports/demo`, {}, importBatchSchema),
    loadGrid: (id: string, body: { team?: string; event?: string; limit: number }) => api.post(`${ws(id)}/imports/grid`, body, importBatchSchema),
    gridStatus: (id: string) => api.get(`${ws(id)}/data-providers/grid`, gridStatusSchema),
    retry: (id: string, importId: string) => api.post(`${ws(id)}/imports/${importId}/retry`, {}, importBatchSchema),
  },
  drafts: {
    list: (id: string) => api.get(`${ws(id)}/draft-scenarios`, z.array(draftScenarioSchema)),
    get: (id: string, scenarioId: string) => api.get(`${ws(id)}/draft-scenarios/${scenarioId}`, draftScenarioSchema),
    create: (id: string, body: SaveDraftScenarioRequest) => api.post(`${ws(id)}/draft-scenarios`, body, draftScenarioSchema),
    update: (id: string, scenarioId: string, body: SaveDraftScenarioRequest) => api.put(`${ws(id)}/draft-scenarios/${scenarioId}`, body, draftScenarioSchema),
    remove: (id: string, scenarioId: string) => api.send("DELETE", `${ws(id)}/draft-scenarios/${scenarioId}`),
    compare: (id: string, a: string, b: string) => api.get(`${ws(id)}/draft-scenarios/compare${querystring({ a, b })}`, draftComparisonSchema),
  },
  intelligence: {
    status: (id: string) => api.get(`${ws(id)}/intelligence/status`, intelligenceStatusSchema),
    ask: (id: string, body: AskIntelligenceRequest) => api.post(`${ws(id)}/intelligence/queries`, body, intelligenceQuerySchema),
    list: (id: string) => api.get(`${ws(id)}/intelligence/queries?pageSize=30`, paginatedSchema(intelligenceQuerySchema)),
  },
  reports: {
    list: (id: string) => api.get(`${ws(id)}/reports`, z.array(reportListItemSchema)),
    get: (id: string, reportId: string) => api.get(`${ws(id)}/reports/${reportId}`, reportSchema),
    create: (id: string, body: CreateReportRequest) => api.post(`${ws(id)}/reports`, body, reportSchema),
    remove: (id: string, reportId: string) => api.send("DELETE", `${ws(id)}/reports/${reportId}`),
  },
};
