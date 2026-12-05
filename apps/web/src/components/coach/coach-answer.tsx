"use client";
import type { EvidenceItem, IntelligenceQueryDto } from "@nexus/shared";
import { AlertTriangle, ChevronDown, Lightbulb, ListChecks, ShieldAlert } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { ConfidenceChip } from "@/components/metric";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { failureMessage, formatEvidenceValue } from "./coach-helpers";

function EvidenceChips({ ids, active, onSelect }: { ids: string[]; active: string | null; onSelect: (id: string) => void }) {
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => onSelect(id)}
          aria-pressed={active === id}
          aria-label={`Show evidence ${id}`}
          className={cn(
            "rounded border px-1 font-mono text-[10px] leading-4 transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
            active === id ? "border-primary bg-primary/20 text-primary" : "border-primary/30 bg-primary/5 text-primary/90 hover:bg-primary/15",
          )}
        >
          {id}
        </button>
      ))}
    </span>
  );
}

function EvidenceRow({ e, workspaceId, highlighted }: { e: EvidenceItem; workspaceId: string; highlighted: boolean }) {
  return (
    <li id={`evidence-${e.id}`} className={cn("rounded-lg border p-3 transition-colors", highlighted ? "border-primary/60 bg-primary/[0.06]" : "border-border/70")}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-primary">{e.id}</span>
            <span className="truncate text-sm">{e.label}</span>
          </div>
          <div className="truncate text-[11px] text-muted-foreground">{e.subject}</div>
        </div>
        <span className="tabular shrink-0 text-sm font-semibold">{formatEvidenceValue(e)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
        {e.sampleSize !== null ? <span className="tabular">n={e.sampleSize}</span> : null}
        {e.coverage !== null ? <span className={cn("tabular", e.coverage < 1 && "text-warning")}>{Math.round(e.coverage * 100)}% coverage</span> : null}
        {e.confidence ? <ConfidenceChip confidence={e.confidence} /> : <Badge variant="secondary">descriptive</Badge>}
        {e.metricId ? <span className="font-mono">{e.metricId}</span> : null}
      </div>
      {e.sourceMatchIds.length > 0 ? (
        <div className="mt-2 flex flex-wrap items-center gap-1 text-[11px]">
          <span className="text-muted-foreground">Source matches:</span>
          {e.sourceMatchIds.slice(0, 5).map((id, i) => (
            <Link key={id} href={`/w/${workspaceId}/matches/${id}`} className="rounded border border-border px-1 font-mono hover:border-primary/40 hover:text-primary">
              #{i + 1}
            </Link>
          ))}
          {e.sourceMatchIds.length > 5 ? <span className="text-muted-foreground">+{e.sourceMatchIds.length - 5} more</span> : null}
        </div>
      ) : null}
    </li>
  );
}

export function CoachAnswer({ query, workspaceId }: { query: IntelligenceQueryDto; workspaceId: string }) {
  const [active, setActive] = useState<string | null>(null);
  const [traceOpen, setTraceOpen] = useState(false);
  const reduce = useReducedMotion();
  const select = (id: string) => {
    setActive(id);
    document.getElementById(`evidence-${id}`)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  };

  if (query.status === "FAILED" || !query.answer) {
    return (
      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="size-4" /> No answer
          </CardTitle>
          <CardDescription>{query.question}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">{failureMessage(query.errorCode ?? "AI_NO_ANSWER")}</CardContent>
      </Card>
    );
  }
  const a = query.answer;

  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2 }} className="grid gap-4 2xl:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="flex min-w-0 flex-col gap-4">
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardDescription className="text-sm text-foreground/80">{query.question}</CardDescription>
              <div className="flex items-center gap-2">
                <span className="text-[11px] text-muted-foreground">Confidence</span>
                <ConfidenceChip confidence={a.confidence} />
              </div>
            </div>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <p className="text-[15px] leading-relaxed">{a.summary}</p>
            <p className="rounded-md border border-border/60 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground">{a.confidenceRationale}</p>

            <section>
              <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <ListChecks className="size-3.5" /> Findings
              </h3>
              <ul className="flex flex-col gap-2">
                {a.findings.map((f) => (
                  <li key={f.statement} className="text-sm leading-relaxed">
                    {f.statement}
                    <EvidenceChips ids={f.evidenceIds} active={active} onSelect={select} />
                  </li>
                ))}
              </ul>
            </section>

            {a.recommendations.length > 0 ? (
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <Lightbulb className="size-3.5" /> Recommendations
                </h3>
                <ul className="flex flex-col gap-2">
                  {a.recommendations.map((r) => (
                    <li key={r.action} className="rounded-lg border border-primary/20 bg-primary/[0.03] p-3">
                      <div className="text-sm font-medium">{r.action}</div>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {r.rationale}
                        <EvidenceChips ids={r.evidenceIds} active={active} onSelect={select} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}

            {a.limitations.length > 0 ? (
              <section>
                <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  <ShieldAlert className="size-3.5" /> Limitations
                </h3>
                <ul className="list-inside list-disc text-xs text-muted-foreground">
                  {a.limitations.map((l) => (
                    <li key={l}>{l}</li>
                  ))}
                </ul>
              </section>
            ) : null}

            <section className="rounded-lg border border-border/60">
              <button
                type="button"
                aria-expanded={traceOpen}
                onClick={() => setTraceOpen((o) => !o)}
                className="flex w-full items-center justify-between px-3 py-2 text-xs text-muted-foreground hover:text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                How this answer was produced
                <ChevronDown className={cn("size-4 transition-transform", traceOpen && "rotate-180")} />
              </button>
              <AnimatePresence initial={false}>
                {traceOpen ? (
                  <motion.div initial={reduce ? false : { height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={reduce ? undefined : { height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
                    <div className="flex flex-col gap-2 border-t border-border/60 px-3 py-3 text-xs">
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground">
                        <span>
                          Model <span className="font-mono text-foreground/80">{query.model}</span>
                        </span>
                        <span>
                          Prompt <span className="font-mono text-foreground/80">{query.promptVersion}</span>
                        </span>
                        <span className="tabular">{(query.latencyMs / 1000).toFixed(1)}s</span>
                      </div>
                      <ol className="flex flex-col gap-1">
                        {query.toolCalls.map((t, i) => (
                          <li key={`${t.name}-${i}`} className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-foreground/80">
                              {i + 1}. {t.name}
                            </span>
                            {t.evidenceIds.length ? <span className="text-muted-foreground">→ {t.evidenceIds.length} evidence item(s)</span> : <span className="text-muted-foreground">→ lookup only</span>}
                          </li>
                        ))}
                        {query.toolCalls.length === 0 ? <li className="text-muted-foreground">No tools were called.</li> : null}
                      </ol>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </section>
          </CardContent>
        </Card>
      </div>
      <Card className="2xl:sticky 2xl:top-6 2xl:max-h-[calc(100dvh-3rem)] 2xl:overflow-y-auto">
        <CardHeader>
          <CardTitle>Evidence</CardTitle>
          <CardDescription>{a.evidence.length} cited item(s), computed deterministically from your match data.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="flex flex-col gap-2">
            {a.evidence.map((e) => (
              <EvidenceRow key={e.id} e={e} workspaceId={workspaceId} highlighted={active === e.id} />
            ))}
          </ul>
        </CardContent>
      </Card>
    </motion.div>
  );
}
