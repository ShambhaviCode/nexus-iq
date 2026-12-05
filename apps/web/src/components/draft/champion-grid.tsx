"use client";
import { CHAMPIONS, ROLES, type Role, type SeriesState, availability, currentStep } from "@nexus/draft-engine";
import { Lock, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { REASON_LABEL, isFearlessReason, matchesSearch } from "./draft-helpers";

const ROLE_LABEL: Record<Role, string> = { TOP: "Top", JUNGLE: "Jungle", MID: "Mid", BOTTOM: "Bot", SUPPORT: "Support" };

export function ChampionGrid({ series, comfortIds, onSelect }: { series: SeriesState; comfortIds: ReadonlySet<string>; onSelect: (championId: string) => void }) {
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<Role | "ALL">("ALL");
  const step = currentStep(series);
  const byId = useMemo(() => {
    if (!step) return null;
    return new Map(availability(series, step.side, step.action).map((a) => [a.championId, a]));
  }, [series, step]);

  const list = CHAMPIONS.filter((c) => (role === "ALL" || c.roles.includes(role)) && matchesSearch(c.name, query));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search champions" placeholder="Search champions" className="pl-8" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <div role="radiogroup" aria-label="Filter by role" className="flex flex-wrap gap-1">
          {(["ALL", ...ROLES] as const).map((r) => (
            <button
              key={r}
              role="radio"
              aria-checked={role === r}
              onClick={() => setRole(r)}
              className={cn(
                "h-8 rounded-md border px-2.5 text-xs transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                role === r ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {r === "ALL" ? "All" : ROLE_LABEL[r]}
            </button>
          ))}
        </div>
      </div>
      {!step ? <p className="text-xs text-muted-foreground">No draft step is waiting — start a game or record the result of the completed one.</p> : null}
      <div className="grid max-h-[30rem] grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5 overflow-y-auto pr-1" role="list" aria-label="Champions">
        {list.length === 0 ? <p className="col-span-full py-8 text-center text-sm text-muted-foreground">No champion matches “{query}”.</p> : null}
        {list.map((c) => {
          const a = byId?.get(c.id);
          const unavailable = !step || (a ? !a.available : false);
          const fearless = isFearlessReason(a?.reason);
          const reason = a?.reason ? REASON_LABEL[a.reason] : !step ? "No step in progress" : undefined;
          const comfort = comfortIds.has(c.id);
          const tile = (
            <button
              type="button"
              aria-label={`${c.name}${reason ? ` — ${reason}` : ""}${comfort ? " — opponent comfort pick" : ""}`}
              aria-disabled={unavailable}
              onClick={() => onSelect(c.id)}
              className={cn(
                "group relative flex aspect-[4/5] w-full flex-col items-center justify-center gap-1 rounded-lg border p-1 text-center transition-[transform,border-color,background-color] duration-150 outline-none focus-visible:ring-2 focus-visible:ring-ring",
                unavailable
                  ? fearless
                    ? "border-warning/30 bg-warning/5 text-muted-foreground"
                    : "border-border/50 bg-card/30 text-muted-foreground/60"
                  : "border-border bg-card/70 hover:-translate-y-0.5 hover:border-primary/50 hover:bg-card",
              )}
            >
              <span
                className={cn(
                  "flex size-9 items-center justify-center rounded-md border text-[11px] font-semibold tracking-wide",
                  unavailable ? "border-border/40 bg-muted/40" : "border-primary/20 bg-gradient-to-br from-elevated to-card text-foreground",
                  a?.reason === "BANNED_THIS_GAME" && "line-through",
                )}
              >
                {initials(c.name)}
              </span>
              <span className="w-full truncate text-[11px] leading-tight">{c.name}</span>
              {fearless ? <Lock aria-hidden className="absolute right-1 top-1 size-3 text-warning" /> : null}
              {comfort ? <span aria-hidden className="absolute left-1 top-1 size-1.5 rounded-full bg-primary shadow-[0_0_6px_var(--primary)]" /> : null}
            </button>
          );
          return (
            <div role="listitem" key={c.id}>
              {reason || comfort ? (
                <Tooltip>
                  <TooltipTrigger asChild>{tile}</TooltipTrigger>
                  <TooltipContent>
                    {reason ? <div>{reason}</div> : null}
                    {comfort ? <div className="text-primary">Opponent comfort pick (from scouting data)</div> : null}
                  </TooltipContent>
                </Tooltip>
              ) : (
                tile
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-4 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-full bg-primary" /> Opponent comfort pick</span>
        <span className="flex items-center gap-1.5"><Lock className="size-3 text-warning" /> Fearless lock</span>
        <span className="flex items-center gap-1.5"><span className="size-2 rounded-sm bg-muted" /> Picked / banned this game</span>
      </div>
    </div>
  );
}
