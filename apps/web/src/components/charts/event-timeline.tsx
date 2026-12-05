"use client";
import type { MatchDetail } from "@nexus/shared";
import { scaleLinear } from "d3";
import { useMemo, useState } from "react";
import { formatDuration } from "@/lib/format";

type Event = MatchDetail["events"][number];

const LANES: { type: string; label: string }[] = [
  { type: "KILL", label: "Kills" },
  { type: "TOWER", label: "Towers" },
  { type: "INHIBITOR", label: "Inhibitors" },
  { type: "VOID_GRUBS", label: "Void grubs" },
  { type: "HERALD", label: "Herald" },
  { type: "DRAGON", label: "Dragons" },
  { type: "BARON", label: "Baron" },
  { type: "ELDER", label: "Elder" },
];

/**
 * D3-scaled SVG timeline of recorded events, one lane per event type, blue side above the lane axis and
 * red below. Purely a rendering of stored events; nothing is interpolated.
 */
export function EventTimeline({ events, durationSeconds }: { events: Event[]; durationSeconds: number }) {
  const [hover, setHover] = useState<Event | null>(null);
  const lanes = useMemo(() => LANES.filter((l) => events.some((e) => e.type === l.type)), [events]);
  const width = 960;
  const laneH = 34;
  const left = 96;
  const right = 16;
  const top = 8;
  const height = top + lanes.length * laneH + 28;
  const x = useMemo(() => scaleLinear().domain([0, durationSeconds]).range([left, width - right]), [durationSeconds]);
  const ticks = x.ticks(Math.min(12, Math.ceil(durationSeconds / 300)));

  if (lanes.length === 0) return <p className="text-sm text-muted-foreground">No events were recorded for this match.</p>;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label={`Event timeline with ${events.length} events`}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={top} y2={height - 22} stroke="rgba(255,255,255,0.06)" />
            <text x={x(t)} y={height - 8} textAnchor="middle" className="fill-muted-foreground" fontSize={10}>
              {formatDuration(t)}
            </text>
          </g>
        ))}
        {lanes.map((lane, i) => {
          const cy = top + i * laneH + laneH / 2;
          return (
            <g key={lane.type}>
              <text x={8} y={cy + 3} className="fill-muted-foreground" fontSize={10.5}>
                {lane.label}
              </text>
              <line x1={left} x2={width - right} y1={cy} y2={cy} stroke="rgba(255,255,255,0.08)" />
              {events
                .filter((e) => e.type === lane.type)
                .map((e, j) => {
                  const blue = e.side === "BLUE";
                  const cyE = cy + (blue ? -6 : 6);
                  const big = lane.type !== "KILL";
                  return (
                    <circle
                      key={`${lane.type}-${j}`}
                      cx={x(e.timestampSeconds)}
                      cy={cyE}
                      r={big ? 5 : 3}
                      fill={blue ? "var(--side-blue)" : "var(--side-red)"}
                      fillOpacity={big ? 0.95 : 0.7}
                      stroke={hover === e ? "white" : "none"}
                      tabIndex={big ? 0 : -1}
                      onMouseEnter={() => setHover(e)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(e)}
                      onBlur={() => setHover(null)}
                    >
                      <title>{`${formatDuration(e.timestampSeconds)} ${e.side} ${lane.label}${e.subtype ? ` (${e.subtype})` : ""}`}</title>
                    </circle>
                  );
                })}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
        <span>
          <span className="mr-3 inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-side-blue" /> Blue (above line)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-side-red" /> Red (below line)
          </span>
        </span>
        <span className="tabular" aria-live="polite">
          {hover ? `${formatDuration(hover.timestampSeconds)} · ${hover.side} ${hover.type.toLowerCase().replaceAll("_", " ")}${hover.subtype ? ` · ${hover.subtype}` : ""}${hover.count ? ` ×${hover.count}` : ""}` : "Hover an objective for details"}
        </span>
      </div>
    </div>
  );
}
