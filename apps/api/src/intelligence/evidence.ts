import type { Confidence, EvidenceItem, MetricResult } from "@nexus/shared";

const RANK: Record<Confidence, number> = { low: 0, medium: 1, high: 2 };

/** Collects evidence produced by tool executions during one query and hands out stable ids (E1, E2, …). */
export class EvidenceRegistry {
  private readonly items = new Map<string, EvidenceItem>();
  private readonly byKey = new Map<string, string>();

  add(item: Omit<EvidenceItem, "id">): string {
    const key = `${item.kind}|${item.subject}|${item.metricId ?? item.label}`;
    const existing = this.byKey.get(key);
    if (existing) return existing;
    const id = `E${this.items.size + 1}`;
    this.items.set(id, { ...item, id });
    this.byKey.set(key, id);
    return id;
  }

  addMetric(subject: string, m: MetricResult): string {
    return this.add({
      kind: "metric",
      label: m.label,
      subject,
      value: m.value,
      unit: m.unit,
      sampleSize: m.sampleSize,
      coverage: m.coverage,
      confidence: m.confidence,
      sourceMatchIds: m.sourceMatchIds,
      metricId: m.metricId,
    });
  }

  get(id: string): EvidenceItem | undefined {
    return this.items.get(id);
  }

  has(id: string): boolean {
    return this.items.has(id);
  }

  all(): EvidenceItem[] {
    return [...this.items.values()];
  }
}

/**
 * Deterministic answer confidence: the weakest cited evidence item decides. Items without their own
 * confidence (e.g. draft state) do not lower it. No citations → low.
 */
export function answerConfidence(cited: EvidenceItem[]): { confidence: Confidence; rationale: string } {
  const rated = cited.filter((e): e is EvidenceItem & { confidence: Confidence } => e.confidence !== null);
  if (cited.length === 0) return { confidence: "low", rationale: "No evidence was cited." };
  if (rated.length === 0) return { confidence: "medium", rationale: "Cited evidence is descriptive (draft state / records) without sample-size ratings." };
  const weakest = rated.reduce((a, b) => (RANK[b.confidence] < RANK[a.confidence] ? b : a));
  const cov = weakest.coverage === null ? "n/a" : `${Math.round(weakest.coverage * 100)}%`;
  return {
    confidence: weakest.confidence,
    rationale: `Weakest cited evidence is ${weakest.id} (${weakest.label}, n=${weakest.sampleSize ?? "?"}, coverage ${cov}). Rules: high = n≥10 and coverage≥90%; medium = n≥5 and coverage≥60%; otherwise low.`,
  };
}

const NUMBER = /(?<![A-Za-z0-9])[-+]?\d{1,3}(?:,\d{3})+(?:\.\d+)?|(?<![A-Za-z0-9])[-+]?\d+(?:\.\d+)?/g;

function candidateValues(e: EvidenceItem): number[] {
  const out: number[] = [];
  const push = (v: number) => {
    out.push(v, Math.round(v), Math.round(v * 10) / 10, Math.round(v * 100) / 100, Math.abs(v), Math.round(Math.abs(v)));
  };
  if (typeof e.value === "number") {
    push(e.value);
    if (e.unit === "ratio" || e.unit === "ratio_delta") push(e.value * 100);
    if (e.unit === "seconds") push(e.value / 60);
  }
  if (e.sampleSize !== null) push(e.sampleSize);
  if (e.coverage !== null) push(e.coverage * 100);
  for (const m of `${e.label} ${e.subject} ${typeof e.value === "string" ? e.value : ""}`.matchAll(NUMBER)) push(Number(m[0].replace(/,/g, "")));
  return out;
}

/**
 * Returns numbers in `text` that do not appear (allowing rounding and ratio→percent) in the cited evidence.
 * Small integers (≤ 5) are allowed as counts ("two dragons", "top 3 picks").
 */
export function ungroundedNumbers(text: string, cited: EvidenceItem[]): string[] {
  const values = cited.flatMap(candidateValues);
  const bad: string[] = [];
  for (const m of text.matchAll(NUMBER)) {
    const raw = m[0];
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n) || (Number.isInteger(n) && Math.abs(n) <= 5)) continue;
    const ok = values.some((v) => Math.abs(v - n) <= Math.max(0.051, Math.abs(n) * 0.005));
    if (!ok) bad.push(raw);
  }
  return bad;
}
