"use client";
import { cn } from "@/lib/utils";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
import { comparePatch } from "@/lib/patch";

export interface WindowState {
  patches: string[];
  lastN?: number;
}

/** Analysis window controls: patch toggles + "last N games". Changes refetch deterministic analytics. */
export function AnalysisWindowControls({ available, value, onChange }: { available: string[]; value: WindowState; onChange: (w: WindowState) => void }) {
  const toggle = (p: string) => onChange({ ...value, patches: value.patches.includes(p) ? value.patches.filter((x) => x !== p) : [...value.patches, p].sort(comparePatch) });
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Analysis window">
      <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Patches</span>
      <button
        type="button"
        onClick={() => onChange({ ...value, patches: [] })}
        aria-pressed={value.patches.length === 0}
        className={cn("h-7 rounded-md border px-2.5 text-xs transition-colors", value.patches.length === 0 ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}
      >
        All
      </button>
      {[...available].sort(comparePatch).map((p) => (
        <button
          key={p}
          type="button"
          onClick={() => toggle(p)}
          aria-pressed={value.patches.includes(p)}
          className={cn("tabular h-7 rounded-md border px-2.5 text-xs transition-colors", value.patches.includes(p) ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground")}
        >
          {p}
        </button>
      ))}
      <span className="ml-2 text-[11px] uppercase tracking-wider text-muted-foreground">Games</span>
      <Select value={value.lastN ? String(value.lastN) : "all"} onValueChange={(v) => onChange({ ...value, lastN: v === "all" ? undefined : Number(v) })}>
        <SelectTrigger className="h-7 w-32 text-xs" aria-label="Number of recent games">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All games</SelectItem>
          <SelectItem value="5">Last 5</SelectItem>
          <SelectItem value="10">Last 10</SelectItem>
          <SelectItem value="20">Last 20</SelectItem>
        </SelectContent>
      </Select>
    </div>
  );
}
