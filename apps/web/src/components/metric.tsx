"use client";
import type { MetricResult } from "@nexus/shared";
import { Info } from "lucide-react";
import { formatMetric } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "./ui/tooltip";

export function ConfidenceChip({ confidence }: { confidence: MetricResult["confidence"] }) {
  const variant = confidence === "high" ? "default" : confidence === "medium" ? "secondary" : "warning";
  return (
    <Badge variant={variant} className="uppercase tracking-wide">
      {confidence === "low" ? "Low sample" : confidence}
    </Badge>
  );
}

function Provenance({ m }: { m: MetricResult }) {
  return (
    <span className="tabular text-[11px] text-muted-foreground">
      n={m.sampleSize}
      {m.coverage < 1 ? <span className="text-warning"> · {Math.round(m.coverage * 100)}% coverage</span> : null}
    </span>
  );
}

function valueTone(m: MetricResult): string {
  if (m.value === null) return "text-muted-foreground";
  if (m.confidence === "low") return "text-muted-foreground";
  if (m.unit === "gold" || m.unit === "ratio_delta") return m.value > 0 ? "text-primary" : m.value < 0 ? "text-side-red" : "";
  return "";
}

/** A single metric with its sample size, coverage and confidence — numbers never appear without provenance. */
export function MetricCard({ m, className }: { m: MetricResult; className?: string }) {
  return (
    <div className={cn("glass glow-hover group relative flex flex-col gap-2 overflow-hidden rounded-2xl p-4", className)}>
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs text-muted-foreground">{m.label}</span>
        <Tooltip>
          <TooltipTrigger aria-label={`About ${m.label}`} className="text-muted-foreground/60 hover:text-foreground">
            <Info className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>
            <div className="font-mono text-[10px] text-muted-foreground">{m.metricId} v{m.version}</div>
            {m.missingReason ? <div className="mt-1 text-warning">{m.missingReason}</div> : null}
            <div className="mt-1">Based on {m.sampleSize} games ({Math.round(m.coverage * 100)}% of the window had the required data).</div>
          </TooltipContent>
        </Tooltip>
      </div>
      <div className={cn("tabular text-2xl font-semibold tracking-tight", valueTone(m), m.confidence === "medium" && "underline decoration-dotted decoration-muted-foreground/50 underline-offset-4")}>
        {formatMetric(m.value, m.unit)}
      </div>
      {m.unit === "ratio" && m.value !== null ? (
        <div className="h-1 overflow-hidden rounded-full bg-white/[0.06]" aria-hidden>
          <div
            className="h-full rounded-full bg-gradient-to-r from-primary/70 to-primary shadow-[0_0_10px_var(--primary)] transition-[width] duration-700"
            style={{ width: `${Math.max(2, Math.min(100, m.value * 100))}%` }}
          />
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <Provenance m={m} />
        {m.confidence !== "high" ? <ConfidenceChip confidence={m.confidence} /> : null}
      </div>
    </div>
  );
}

export function MetricGrid({ metrics, className }: { metrics: MetricResult[]; className?: string }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 xl:grid-cols-4", className)}>
      {metrics.map((m) => (
        <MetricCard key={m.metricId} m={m} />
      ))}
    </div>
  );
}

/** Dense table variant for long metric lists. */
export function MetricTable({ metrics }: { metrics: MetricResult[] }) {
  return (
    <div className="divide-y divide-border/60 rounded-xl border border-border/80 bg-card/60">
      {metrics.map((m) => (
        <div key={m.metricId} className="flex items-center justify-between gap-4 px-4 py-2.5">
          <div className="min-w-0">
            <div className="text-sm leading-snug">{m.label}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2">
              <Provenance m={m} />
              {m.confidence === "low" ? <span className="text-[10px] uppercase tracking-wide text-warning">low sample</span> : null}
            </div>
            {m.missingReason ? <div className="text-[11px] text-warning">{m.missingReason}</div> : null}
          </div>
          <span className={cn("tabular shrink-0 text-right text-sm font-semibold", valueTone(m))}>{formatMetric(m.value, m.unit)}</span>
        </div>
      ))}
    </div>
  );
}

export function pickMetrics(metrics: MetricResult[], ids: string[]): MetricResult[] {
  return ids.flatMap((id) => metrics.filter((m) => m.metricId === id));
}

export function metricsWithPrefix(metrics: MetricResult[], prefix: string): MetricResult[] {
  return metrics.filter((m) => m.metricId.startsWith(`${prefix}.`));
}
