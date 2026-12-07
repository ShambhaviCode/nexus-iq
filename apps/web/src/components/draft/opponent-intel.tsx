"use client";
import { suggestBans } from "@nexus/draft-engine";
import type { TeamScoutingReport } from "@nexus/shared";
import { Radar } from "lucide-react";
import { ConfidenceChip } from "@/components/metric";
import { EmptyState, ErrorState } from "@/components/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { champ } from "@/lib/format";
import { useScouting } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";
import { scoutingBanPool } from "./draft-helpers";

export interface IntelTarget {
  teamId: string;
  name: string;
}

function CountList({ title, items, note }: { title: string; items: { label: string; value: string }[]; note: string }) {
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium">{title}</span>
        <span className="text-[10px] text-muted-foreground">{note}</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No data in this window.</p>
      ) : (
        <ul className="divide-y divide-border/50 rounded-md border border-border/60">
          {items.map((i) => (
            <li key={i.label} className="flex items-center justify-between px-2 py-1 text-xs">
              <span className="truncate">{i.label}</span>
              <span className="tabular text-muted-foreground">{i.value}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Top picks used for grid highlighting: most-picked champions in the scouting window. */
export function comfortPicks(report: TeamScoutingReport | undefined, limit = 10): string[] {
  if (!report) return [];
  return [...report.champions].sort((a, b) => b.picks - a.picks || b.wins - a.wins).slice(0, limit).map((c) => c.champion);
}

export function OpponentIntel({ workspaceId, targets, target, onTarget, unavailable = [] }: { workspaceId: string; targets: IntelTarget[]; target: IntelTarget | null; onTarget: (t: IntelTarget) => void; unavailable?: string[] }) {
  const scouting = useScouting(workspaceId, target?.teamId, {});
  const winRate = scouting.data?.metrics.find((m) => m.metricId === "results.win_rate");
  const suggestedBans = suggestBans({ opponentPool: scoutingBanPool(scouting.data?.champions ?? []), unavailable });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Radar className="size-4 text-primary" /> Opponent intel
        </CardTitle>
        <CardDescription>Data-backed draft tendencies from deterministic scouting analytics.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {targets.length > 1 ? (
          <div role="radiogroup" aria-label="Team to scout" className="flex gap-1">
            {targets.map((t) => (
              <button
                key={t.teamId}
                role="radio"
                aria-checked={target?.teamId === t.teamId}
                onClick={() => onTarget(t)}
                className={cn("h-7 rounded-md border px-2 text-xs", target?.teamId === t.teamId ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground")}
              >
                {t.name}
              </button>
            ))}
          </div>
        ) : null}
        {!target ? (
          <EmptyState
            className="py-8"
            title="No scouting data for these teams"
            description="Pick a team from your workspace data in the series setup to see its comfort picks, first-pick priorities and the bans it draws. Custom team names have no match history."
          />
        ) : scouting.error ? (
          <ErrorState error={scouting.error} onRetry={() => void scouting.refetch()} />
        ) : !scouting.data ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-32" />
            <Skeleton className="h-24" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between text-xs">
              <span className="text-muted-foreground">
                {scouting.data.teamName} · {scouting.data.window.games} games · {scouting.data.record.wins}W {scouting.data.record.losses}L
              </span>
              {winRate ? <ConfidenceChip confidence={winRate.confidence} /> : null}
            </div>
            <CountList
              title="Suggested bans"
              note="Deterministic: usage × smoothed win rate"
              items={suggestedBans.map((c) => ({ label: champ(c.champion), value: c.reason }))}
            />
            <CountList
              title="Most picked"
              note="picks · wins"
              items={comfortPicks(scouting.data, 8).flatMap((name) => {
                const c = scouting.data?.champions.find((x) => x.champion === name);
                return c ? [{ label: champ(c.champion), value: `${c.picks} · ${c.wins}W` }] : [];
              })}
            />
            <CountList title="First-pick priority" note="times" items={scouting.data.draft.firstPickPriority.slice(0, 5).map((c) => ({ label: champ(c.champion), value: String(c.count) }))} />
            <CountList title="Banned against them" note="bans" items={scouting.data.draft.bansAgainst.slice(0, 6).map((c) => ({ label: champ(c.champion), value: String(c.count) }))} />
          </>
        )}
      </CardContent>
    </Card>
  );
}
