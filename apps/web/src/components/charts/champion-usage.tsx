"use client";
import type { TeamScoutingReport } from "@nexus/shared";
import { useMemo } from "react";
import { EChart, axisStyle, baseTooltip, chartTheme } from "./echart";

export function ChampionUsageChart({ champions, limit = 12 }: { champions: TeamScoutingReport["champions"]; limit?: number }) {
  const top = useMemo(() => [...champions].sort((a, b) => b.picks - a.picks || b.wins - a.wins).slice(0, limit).reverse(), [champions, limit]);
  const option = useMemo(
    () => ({
      grid: { left: 92, right: 24, top: 8, bottom: 24 },
      tooltip: { ...baseTooltip, trigger: "axis", axisPointer: { type: "shadow" } },
      legend: { bottom: 0, textStyle: { color: chartTheme.faint, fontSize: 11 }, itemWidth: 10, itemHeight: 10 },
      xAxis: { type: "value", minInterval: 1, ...axisStyle },
      yAxis: { type: "category", data: top.map((c) => c.champion), ...axisStyle, axisLabel: { color: chartTheme.text, fontSize: 11 }, splitLine: { show: false } },
      series: [
        { name: "Wins", type: "bar", stack: "p", data: top.map((c) => c.wins), itemStyle: { color: chartTheme.lime, borderRadius: [0, 0, 0, 0] }, barWidth: 12 },
        { name: "Losses", type: "bar", stack: "p", data: top.map((c) => c.picks - c.wins), itemStyle: { color: "rgba(255,255,255,0.14)", borderRadius: [0, 3, 3, 0] } },
      ],
    }),
    [top],
  );
  return <EChart option={option} className="h-80" ariaLabel={`Most picked champions: ${[...top].reverse().map((c) => `${c.champion} ${c.picks} picks ${c.wins} wins`).join("; ")}`} />;
}
