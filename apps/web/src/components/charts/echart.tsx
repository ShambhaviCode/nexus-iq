"use client";
import { BarChart, CustomChart, HeatmapChart, LineChart, RadarChart, ScatterChart } from "echarts/charts";
import { DataZoomComponent, GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, RadarComponent, TooltipComponent, VisualMapComponent } from "echarts/components";
import * as echarts from "echarts/core";
import type { EChartsCoreOption } from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

echarts.use([LineChart, BarChart, ScatterChart, RadarChart, HeatmapChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, RadarComponent, VisualMapComponent, DataZoomComponent, SVGRenderer]);

/** Theme values mirror globals.css tokens (ECharts cannot read CSS variables directly). */
export const chartTheme = {
  text: "#a3a9b5",
  faint: "#6d7380",
  grid: "rgba(255,255,255,0.06)",
  lime: "#c8f24a",
  blue: "#5b9cff",
  red: "#ff6b6b",
  cyan: "#5fd4e0",
  violet: "#b48cff",
  tooltipBg: "#1c1f25",
  tooltipBorder: "#2e333c",
} as const;

export const baseTooltip = {
  backgroundColor: chartTheme.tooltipBg,
  borderColor: chartTheme.tooltipBorder,
  textStyle: { color: "#e8eaed", fontSize: 12 },
  extraCssText: "border-radius:8px;box-shadow:0 10px 30px rgba(0,0,0,.4)",
};

export const axisStyle = {
  axisLine: { lineStyle: { color: chartTheme.grid } },
  axisTick: { show: false },
  axisLabel: { color: chartTheme.faint, fontSize: 11 },
  splitLine: { lineStyle: { color: chartTheme.grid } },
};

/**
 * Minimal ECharts wrapper (SVG renderer: crisp at any DPI, printable). The option must be built only from
 * API data. `ariaLabel` describes the chart for screen readers; a data-table alternative accompanies charts.
 */
export function EChart({ option, className, ariaLabel, onClick }: { option: EChartsCoreOption; className?: string; ariaLabel: string; onClick?: (params: { dataIndex: number; seriesIndex?: number }) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const instance = echarts.init(ref.current, undefined, { renderer: "svg" });
    chart.current = instance;
    const ro = new ResizeObserver(() => instance.resize());
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption({ animationDuration: 500, animationEasing: "cubicOut", textStyle: { fontFamily: "var(--font-geist-sans)" }, ...option }, { notMerge: true });
  }, [option]);

  useEffect(() => {
    const instance = chart.current;
    if (!instance || !onClick) return;
    const handler = (p: unknown) => {
      if (p && typeof p === "object" && "dataIndex" in p && typeof p.dataIndex === "number") {
        onClick({ dataIndex: p.dataIndex, seriesIndex: "seriesIndex" in p && typeof p.seriesIndex === "number" ? p.seriesIndex : undefined });
      }
    };
    instance.on("click", handler);
    return () => {
      instance.off("click", handler);
    };
  }, [onClick]);

  return <div ref={ref} role="img" aria-label={ariaLabel} className={cn("h-72 w-full", className)} />;
}
