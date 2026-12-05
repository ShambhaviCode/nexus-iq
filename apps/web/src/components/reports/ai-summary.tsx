"use client";
import type { IntelligenceAnswer, ReportContent } from "@nexus/shared";
import { Sparkles } from "lucide-react";
import { ConfidenceChip } from "@/components/metric";
import { Badge } from "@/components/ui/badge";
import { formatMetric } from "@/lib/format";

const STATUS_NOTE: Record<Exclude<ReportContent["aiStatus"], "INCLUDED">, string> = {
  NOT_REQUESTED: "No AI summary was requested for this report. All sections below are deterministic analytics.",
  NOT_CONFIGURED: "An AI summary was requested, but the AI coach is not configured on this server. The report contains deterministic analytics only.",
  FAILED: "An AI summary was requested but could not be produced with verifiable evidence, so it was left out. The analytics below are unaffected.",
};

function EvidenceValue({ value, unit }: { value: number | string | null; unit: string | null }) {
  if (typeof value === "number") return <>{formatMetric(value, unit ?? "count")}</>;
  return <>{value ?? "—"}</>;
}

export function AiSummary({ status, answer }: { status: ReportContent["aiStatus"]; answer: IntelligenceAnswer | null }) {
  if (status !== "INCLUDED" || !answer) {
    return (
      <div className="rounded-xl border border-dashed border-border px-4 py-3 text-xs text-muted-foreground">
        <Sparkles className="mr-1.5 inline size-3.5" />
        {status === "INCLUDED" ? STATUS_NOTE.FAILED : STATUS_NOTE[status]}
      </div>
    );
  }
  const byId = new Map(answer.evidence.map((e) => [e.id, e]));
  return (
    <section className="rounded-xl border border-primary/25 bg-primary/[0.03] p-5" aria-labelledby="ai-summary-title">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="ai-summary-title" className="flex items-center gap-2 text-sm font-semibold">
          <Sparkles className="size-4 text-primary" /> AI executive summary
        </h2>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          Confidence <ConfidenceChip confidence={answer.confidence} />
        </div>
      </div>
      <p className="text-sm leading-relaxed">{answer.summary}</p>
      {answer.findings.length ? (
        <>
          <h3 className="mb-2 mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">Findings</h3>
          <ul className="flex flex-col gap-2">
            {answer.findings.map((f, i) => (
              <li key={i} className="text-sm">
                {f.statement}{" "}
                {f.evidenceIds.map((id) => (
                  <Badge key={id} variant="outline" className="ml-1 font-mono">
                    {id}
                  </Badge>
                ))}
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {answer.recommendations.length ? (
        <>
          <h3 className="mb-2 mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">Recommendations</h3>
          <ol className="flex list-decimal flex-col gap-2 pl-5">
            {answer.recommendations.map((r, i) => (
              <li key={i} className="text-sm">
                <span className="font-medium">{r.action}</span> <span className="text-muted-foreground">— {r.rationale}</span>{" "}
                {r.evidenceIds.map((id) => (
                  <Badge key={id} variant="outline" className="ml-1 font-mono">
                    {id}
                  </Badge>
                ))}
              </li>
            ))}
          </ol>
        </>
      ) : null}
      <h3 className="mb-2 mt-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">Evidence cited</h3>
      <div className="divide-y divide-border/60 rounded-lg border border-border/70">
        {[...byId.values()].map((e) => (
          <div key={e.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
            <span className="min-w-0 truncate">
              <span className="font-mono text-primary">{e.id}</span> · {e.label} <span className="text-muted-foreground">({e.subject})</span>
            </span>
            <span className="tabular shrink-0">
              <EvidenceValue value={e.value} unit={e.unit} />
              {e.sampleSize !== null ? <span className="ml-2 text-muted-foreground">n={e.sampleSize}</span> : null}
            </span>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">{answer.confidenceRationale}</p>
      {answer.limitations.length ? (
        <ul className="mt-2 list-disc pl-5 text-xs text-muted-foreground">
          {answer.limitations.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
