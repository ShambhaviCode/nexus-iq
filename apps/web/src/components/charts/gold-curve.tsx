"use client";
import type { TeamMacroReport } from "@nexus/shared";
import { useMemo } from "react";
import { EChart, axisStyle, baseTooltip, chartTheme } from "./echart";

type Curve = TeamMacroReport["goldDiffCurve"];

/** Minutes reached by fewer games than this are not plotted: their mean and CI are dominated by a few long games. */
export const MIN_GAMES_PER_MINUTE = 5;

/** Mean gold difference per minute with its 95% CI band (from the analytics service; nothing interpolated). */
export function GoldCurveChart({ curve: fullCurve, height = "h-72", compare }: { curve: Curve; height?: string; compare?: { name: string; curve: Curve; color?: string } }) {
  const curve = useMemo(() => fullCurve.filter((p) => p.n >= MIN_GAMES_PER_MINUTE), [fullCurve]);
  const hidden = fullCurve.length - curve.length;
  const option = useMemo(() => {
    const minutes = curve.map((p) => p.minute);
    const lower = curve.map((p) => (p.lower === null ? null : Math.round(p.lower)));
    const band = curve.map((p) => (p.lower === null || p.upper === null ? null : Math.round(p.upper - p.lower)));
    return {
      grid: { left: 52, right: 16, top: 24, bottom: 32 },
      tooltip: {
        ...baseTooltip,
        trigger: "axis",
        formatter: (params: { seriesName: string; data: number | null; dataIndex: number }[]) => {
          const i = params[0]?.dataIndex ?? 0;
          const p = curve[i];
          if (!p) return "";
          const ci = p.lower !== null && p.upper !== null ? `95% CI ${Math.round(p.lower)} … ${Math.round(p.upper)}` : "CI n/a (n<2)";
          const cmp = compare?.curve.find((c) => c.minute === p.minute && c.n >= MIN_GAMES_PER_MINUTE);
          return `<b>${p.minute}:00</b><br/>Mean ${Math.round(p.mean).toLocaleString()} gold<br/><span style="color:#8a919e">${ci} · n=${p.n}</span>${cmp && compare ? `<br/>${compare.name}: ${Math.round(cmp.mean).toLocaleString()}` : ""}`;
        },
      },
      xAxis: { type: "category", data: minutes, name: "min", nameTextStyle: { color: chartTheme.faint }, boundaryGap: false, ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", ...axisStyle, axisLabel: { ...axisStyle.axisLabel, formatter: (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(v)) } },
      series: [
        { name: "ci-lower", type: "line", data: lower, stack: "ci", symbol: "none", lineStyle: { opacity: 0 }, silent: true },
        { name: "95% CI", type: "line", data: band, stack: "ci", symbol: "none", lineStyle: { opacity: 0 }, areaStyle: { color: "rgba(200,242,74,0.12)" }, silent: true },
        {
          name: "Mean gold diff",
          type: "line",
          data: curve.map((p) => Math.round(p.mean)),
          symbol: "none",
          smooth: 0.25,
          lineStyle: { width: 2.5, color: chartTheme.lime },
          markLine: { silent: true, symbol: "none", lineStyle: { color: "rgba(255,255,255,0.25)", type: "dashed" }, data: [{ yAxis: 0 }], label: { show: false } },
        },
        ...(compare
          ? [
              {
                name: compare.name,
                type: "line",
                data: curve.map((p) => {
                  const c = compare.curve.find((x) => x.minute === p.minute && x.n >= MIN_GAMES_PER_MINUTE);
                  return c ? Math.round(c.mean) : null;
                }),
                symbol: "none",
                smooth: 0.25,
                lineStyle: { width: 2, color: compare.color ?? chartTheme.blue },
              },
            ]
          : []),
      ],
    };
  }, [curve, compare]);
  const summary = curve.filter((p) => [10, 15, 20].includes(p.minute)).map((p) => `${p.minute} min: ${Math.round(p.mean)}`).join(", ");
  return (
    <div>
      <EChart option={option} className={height} ariaLabel={`Mean gold difference by minute. ${summary}`} />
      {hidden > 0 ? (
        <p className="mt-1 text-[11px] text-muted-foreground">
          Showing minutes reached in at least {MIN_GAMES_PER_MINUTE} games; {hidden} later minute{hidden === 1 ? "" : "s"} omitted (too few games for a stable mean).
        </p>
      ) : null}
    </div>
  );
}
