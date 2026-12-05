"use client";
import { useMemo } from "react";
import { EChart, axisStyle, baseTooltip, chartTheme } from "@/components/charts/echart";
import { type MacroSectionData, goldCurveSeries } from "./report-data";

/** Mean per-minute gold difference with its 95% CI band. All values come from the analytics service. */
export function GoldCurveChart({ curve, teamName }: { curve: MacroSectionData["goldDiffCurve"]; teamName: string }) {
  const option = useMemo(() => {
    const s = goldCurveSeries(curve);
    return {
      grid: { left: 52, right: 16, top: 16, bottom: 32 },
      tooltip: {
        ...baseTooltip,
        trigger: "axis",
        formatter: (params: unknown) => {
          if (!Array.isArray(params) || params.length === 0) return "";
          const first: unknown = params[0];
          const idx = first && typeof first === "object" && "dataIndex" in first && typeof first.dataIndex === "number" ? first.dataIndex : -1;
          const p = curve[idx];
          if (!p) return "";
          const ci = p.lower !== null && p.upper !== null ? `<br/>95% CI ${Math.round(p.lower)} … ${Math.round(p.upper)}` : "";
          return `Minute ${p.minute}<br/><b>${p.mean >= 0 ? "+" : ""}${Math.round(p.mean)}</b> gold (n=${p.n})${ci}`;
        },
      },
      xAxis: { type: "category", data: s.minutes, name: "min", nameTextStyle: { color: chartTheme.faint }, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle },
      series: [
        { name: "lower", type: "line", data: s.lower, stack: "ci", symbol: "none", lineStyle: { opacity: 0 }, silent: true },
        { name: "95% CI", type: "line", data: s.band, stack: "ci", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(200,242,74,0.12)" }, silent: true },
        {
          name: `${teamName} mean`,
          type: "line",
          data: s.mean,
          symbol: "none",
          smooth: 0.25,
          lineStyle: { color: chartTheme.lime, width: 2 },
          markLine: { silent: true, symbol: "none", data: [{ yAxis: 0 }], lineStyle: { color: chartTheme.faint, type: "dashed" }, label: { show: false } },
        },
      ],
    };
  }, [curve, teamName]);
  return <EChart option={option} ariaLabel={`Mean gold difference per minute for ${teamName} with 95% confidence band`} className="h-64" />;
}
