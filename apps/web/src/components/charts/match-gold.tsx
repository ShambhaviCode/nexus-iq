"use client";
import type { MatchDetail } from "@nexus/shared";
import { useMemo } from "react";
import { EChart, axisStyle, baseTooltip, chartTheme } from "./echart";

/** Blue-minus-red gold per minute from the stored timeline; area is coloured by which side leads. */
export function MatchGoldChart({ timeline, blueName, redName }: { timeline: MatchDetail["goldTimeline"]; blueName: string; redName: string }) {
  const option = useMemo(() => {
    const diff = timeline.map((g) => g.blue - g.red);
    return {
      grid: { left: 52, right: 16, top: 20, bottom: 30 },
      tooltip: {
        ...baseTooltip,
        trigger: "axis",
        formatter: (params: { dataIndex: number }[]) => {
          const g = timeline[params[0]?.dataIndex ?? 0];
          if (!g) return "";
          const d = g.blue - g.red;
          return `<b>${g.minute}:00</b><br/>${d >= 0 ? blueName : redName} +${Math.abs(d).toLocaleString()}<br/><span style="color:#8a919e">${blueName} ${g.blue.toLocaleString()} · ${redName} ${g.red.toLocaleString()}</span>`;
        },
      },
      xAxis: { type: "category", data: timeline.map((g) => g.minute), boundaryGap: false, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => (Math.abs(v) >= 1000 ? `${Number((v / 1000).toFixed(1))}k` : String(v)) } },
      // Two series split at zero so each side's lead is filled in its own colour (no visualMap needed).
      series: [
        {
          name: `${blueName} ahead`,
          type: "line",
          data: diff.map((d) => Math.max(0, d)),
          symbol: "none",
          lineStyle: { width: 2, color: chartTheme.blue },
          areaStyle: { color: "rgba(91,156,255,0.22)", origin: 0 },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: 0 }], lineStyle: { color: "rgba(255,255,255,0.3)", type: "dashed" }, label: { show: false } },
        },
        {
          name: `${redName} ahead`,
          type: "line",
          data: diff.map((d) => Math.min(0, d)),
          symbol: "none",
          lineStyle: { width: 2, color: chartTheme.red },
          areaStyle: { color: "rgba(255,107,107,0.22)", origin: 0 },
        },
      ],
    };
  }, [timeline, blueName, redName]);
  const last = timeline[timeline.length - 1];
  return <EChart option={option} className="h-64" ariaLabel={`Gold difference over time; final ${last ? last.blue - last.red : 0} for blue`} />;
}
