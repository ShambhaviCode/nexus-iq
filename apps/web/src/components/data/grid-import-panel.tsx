"use client";
import { Loader2, Radio, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describeApiError } from "@/components/settings/errors";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useGridStatus, useLoadGrid, useProviders } from "@/lib/hooks/data";
import { cn } from "@/lib/utils";

const QUICK_TEAMS = ["Cloud9 Kia", "Team Liquid", "FlyQuest", "G2 Esports", "T1", "Gen.G"];

/** Import official GRID series by team or event. Only rendered usefully when the analytics service has the licensed data. */
export function GridImportPanel({ workspaceId, onOpenBatch }: { workspaceId: string; onOpenBatch: (id: string) => void }) {
  const providers = useProviders(workspaceId);
  const grid = providers.data?.find((p) => p.id === "grid");
  const available = grid?.status === "AVAILABLE";
  const status = useGridStatus(workspaceId, available);
  const load = useLoadGrid(workspaceId);
  const [team, setTeam] = useState("Cloud9 Kia");
  const [event, setEvent] = useState("");
  const [limit, setLimit] = useState(20);

  const submit = (override?: { team?: string; event?: string }) => {
    const body = {
      team: (override?.team ?? team).trim() || undefined,
      event: (override?.event ?? event).trim() || undefined,
      limit,
    };
    if (!body.team && !body.event) {
      toast.error("Give a team or an event to import.");
      return;
    }
    load.mutate(body, {
      onSuccess: (batch) =>
        batch.duplicateOf
          ? toast.info("Already imported", { description: "These GRID games are already in this workspace.", action: { label: "View", onClick: () => onOpenBatch(batch.duplicateOf ?? batch.id) } })
          : toast.success("GRID import queued", { description: `${batch.fileName} is being converted and analysed.` }),
      onError: (e) => toast.error(describeApiError(e, "GRID import failed.")),
    });
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border p-5",
        available ? "border-primary/30 bg-gradient-to-br from-primary/[0.08] via-card to-card" : "border-border bg-card/60",
      )}
      data-testid="grid-import"
    >
      {available ? <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-64 rounded-full bg-primary/10 blur-3xl" /> : null}
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Radio className={cn("size-4", available ? "text-primary" : "text-muted-foreground")} />
            Official GRID esports data
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide", available ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
              {available ? "Connected" : "Not connected"}
            </span>
          </div>
          <p className="mt-1.5 max-w-xl text-xs leading-relaxed text-muted-foreground">
            Real LCK, LEC, LTA and LCS games from GRID, converted on the analytics service: box scores, Fearless drafts, objectives, gold
            curves and event timelines. Roles are inferred from lane positions and flagged as such.
          </p>
        </div>
        {status.data ? (
          <div className="text-right text-xs text-muted-foreground">
            <div className="tabular text-2xl font-semibold text-foreground">{status.data.seriesCount}</div>
            series · {status.data.events.length} events
          </div>
        ) : null}
      </div>

      {available ? (
        <div className="relative mt-4 flex flex-col gap-3">
          <div className="flex flex-wrap gap-1.5">
            {QUICK_TEAMS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTeam(t);
                  setEvent("");
                }}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs transition-colors",
                  team === t ? "border-primary/60 bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="grid gap-2 sm:grid-cols-[1fr_1fr_90px_auto]">
            <Input aria-label="Team" placeholder="Team (e.g. Cloud9 Kia)" value={team} onChange={(e) => setTeam(e.target.value)} />
            <Input
              aria-label="Event"
              placeholder="Event (optional, e.g. LCS - Split 3 2026)"
              list="grid-events"
              value={event}
              onChange={(e) => setEvent(e.target.value)}
            />
            <Input aria-label="Series limit" type="number" min={1} max={60} value={limit} onChange={(e) => setLimit(Math.max(1, Math.min(60, Number(e.target.value) || 1)))} />
            <Button onClick={() => submit()} disabled={load.isPending}>
              {load.isPending ? <Loader2 className="animate-spin" /> : <Radio />} Import from GRID
            </Button>
          </div>
          <datalist id="grid-events">
            {status.data?.events.map((e) => (
              <option key={e.event} value={e.event}>
                {e.series} series
              </option>
            ))}
          </datalist>
          <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <ShieldCheck className="size-3.5" /> Licensed for the Sky&apos;s The Limit 2026 hackathon only. The data stays on this machine and is never bundled with the project.
          </p>
        </div>
      ) : grid?.reason ? (
        <p className="relative mt-3 text-xs text-muted-foreground">{grid.reason}</p>
      ) : null}
    </div>
  );
}
