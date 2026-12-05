"use client";
import type { CreateReportRequest } from "@nexus/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endpoints } from "@/lib/api/endpoints";
import { qk } from "./queries";

export const useReports = (ws: string) => useQuery({ queryKey: qk.reports(ws), queryFn: () => endpoints.reports.list(ws) });
export const useReport = (ws: string, reportId: string) => useQuery({ queryKey: qk.report(ws, reportId), queryFn: () => endpoints.reports.get(ws, reportId) });
export const useAiStatus = (ws: string) => useQuery({ queryKey: qk.aiStatus(ws), queryFn: () => endpoints.intelligence.status(ws), staleTime: 60_000 });

export function useCreateReport(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateReportRequest) => endpoints.reports.create(ws, body),
    onSuccess: (report) => {
      qc.setQueryData(qk.report(ws, report.id), report);
      return qc.invalidateQueries({ queryKey: qk.reports(ws) });
    },
  });
}

export function useDeleteReport(ws: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) => endpoints.reports.remove(ws, reportId),
    onSuccess: (_void, reportId) => {
      qc.removeQueries({ queryKey: qk.report(ws, reportId) });
      return qc.invalidateQueries({ queryKey: qk.reports(ws) });
    },
  });
}
