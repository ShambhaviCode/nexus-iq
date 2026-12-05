"use client";
import { Loader2 } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

const STAGES = ["Selecting analytical tools", "Running deterministic analytics", "Building the evidence package", "Validating citations and figures"];

/**
 * Orientation for a multi-second request. The pipeline runs server-side in one call, so stages advance on
 * elapsed time and are labelled as typical stages — not live status.
 */
export function CoachProgress() {
  const [elapsed, setElapsed] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    const started = Date.now();
    const t = setInterval(() => setElapsed((Date.now() - started) / 1000), 250);
    return () => clearInterval(t);
  }, []);
  const stage = Math.min(STAGES.length - 1, Math.floor(elapsed / 3));
  return (
    <div role="status" aria-live="polite" className="rounded-xl border border-primary/20 bg-primary/[0.03] p-5">
      <div className="mb-3 flex items-center justify-between text-sm">
        <span className="flex items-center gap-2 font-medium">
          <Loader2 className="size-4 animate-spin text-primary" /> Analysing…
        </span>
        <span className="tabular font-mono text-xs text-muted-foreground">{elapsed.toFixed(1)}s</span>
      </div>
      <ol className="flex flex-col gap-1.5">
        {STAGES.map((s, i) => (
          <motion.li
            key={s}
            initial={reduce ? false : { opacity: 0, x: -4 }}
            animate={{ opacity: i <= stage ? 1 : 0.4, x: 0 }}
            transition={{ duration: 0.18, delay: reduce ? 0 : i * 0.05 }}
            className="flex items-center gap-2 text-xs"
          >
            <span className={i < stage ? "size-1.5 rounded-full bg-primary" : i === stage ? "size-1.5 animate-pulse rounded-full bg-primary" : "size-1.5 rounded-full bg-muted-foreground/40"} />
            {s}
          </motion.li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] text-muted-foreground">Typical pipeline stages, shown for orientation while the server works.</p>
    </div>
  );
}
