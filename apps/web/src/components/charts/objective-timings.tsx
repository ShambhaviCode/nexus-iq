"use client";
import type { TeamMacroReport } from "@nexus/shared";
import { useMemo } from "react";
import { formatDuration } from "@/lib/format";
import { EChart, axisStyle, baseTooltip, chartTheme } from "./echart";

/** P25–P75 range bars with a median marker for each first-objective timing. Objectives with no data are omitted. */
export function ObjectiveTimingChart({ timings }: { timings: TeamMacroReport["objectiveTimings"] }) {
  const rows = useMemo(() => timings.filter((t) => t.p25 !== null && t.p75 !== null && t.medianSeconds !== null), [timings]);
  const option = useMemo(
    () => ({
      grid: { left: 92, right: 24, top: 8, bottom: 28 },
      tooltip: {
        ...baseTooltip,
        trigger: "axis",
        axisPointer: { type: "shadow" },
        formatter: (params: { dataIndex: number }[]) => {
          const t = rows[params[0]?.dataIndex ?? 0];
          if (!t || t.p25 === null || t.p75 === null || t.medianSeconds === null) return "";
          return `<b>First ${t.type.toLowerCase().replaceAll("_", " ")}</b><br/>Median ${formatDuration(t.medianSeconds)} · IQR ${formatDuration(t.p25)}–${formatDuration(t.p75)}<br/><span style="color:#8a919e">n=${t.n}${t.controlRate !== null ? ` · secured ${Math.round(t.controlRate * 100)}%` : ""}</span>`;
        },
      },
      xAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => formatDuration(v) } },
      yAxis: { type: "category", data: rows.map((t) => t.type.toLowerCase().replaceAll("_", " ")), ...axisStyle, axisLabel: { color: chartTheme.text, fontSize: 11 }, splitLine: { show: false } },
      series: [
        { type: "bar", stack: "r", data: rows.map((t) => t.p25), itemStyle: { color: "transparent" }, silent: true, barWidth: 12 },
        { type: "bar", stack: "r", data: rows.map((t) => (t.p75 ?? 0) - (t.p25 ?? 0)), itemStyle: { color: "rgba(91,156,255,0.35)", borderRadius: 3 } },
        { type: "scatter", data: rows.map((t) => t.medianSeconds), symbolSize: 10, itemStyle: { color: chartTheme.lime, borderColor: "#111", borderWidth: 1 } },
      ],
    }),
    [rows],
  );
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No objective timings: games in this window lack event data.</p>;
  return <EChart option={option} className="h-64" ariaLabel={`Objective timings: ${rows.map((t) => `${t.type} median ${formatDuration(t.medianSeconds ?? 0)}`).join(", ")}`} />;
}
