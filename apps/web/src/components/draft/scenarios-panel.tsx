"use client";
import { type SeriesState, championName, parseSeries, serializeSeries } from "@nexus/draft-engine";
import type { DraftScenarioDto } from "@nexus/shared";
import { FolderOpen, GitCompare, Loader2, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCan } from "@/components/workspace-context";
import { ApiError } from "@/lib/api/client";
import { formatDate } from "@/lib/format";
import { useDeleteDraftScenario, useDraftCompare, useDraftScenarios, useSaveDraftScenario } from "@/lib/hooks/draft";

export interface LoadedScenario {
  id: string;
  name: string;
  notes: string | null;
}

function errorText(e: unknown): string {
  return e instanceof ApiError ? e.message : "The request failed.";
}

function ChampList({ label, ids }: { label: string; ids: string[] }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-widest text-muted-foreground">{label}</div>
      <div className="mt-1 text-xs">{ids.length ? ids.map(championName).join(", ") : "—"}</div>
    </div>
  );
}

function ComparePanel({ workspaceId, scenarios }: { workspaceId: string; scenarios: DraftScenarioDto[] }) {
  const [a, setA] = useState<string | undefined>();
  const [b, setB] = useState<string | undefined>();
  const cmp = useDraftCompare(workspaceId, a, b);
  const pick = (value: string | undefined, set: (v: string) => void, label: string) => (
    <Select value={value} onValueChange={set}>
      <SelectTrigger aria-label={label} className="h-8 text-xs">
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        {scenarios.map((s) => (
          <SelectItem key={s.id} value={s.id}>
            {s.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border/70 p-3">
      <div className="flex items-center gap-2 text-xs font-medium">
        <GitCompare className="size-3.5 text-primary" /> Compare scenarios (current game of each)
      </div>
      <div className="grid grid-cols-2 gap-2">
        {pick(a, setA, "Scenario A")}
        {pick(b, setB, "Scenario B")}
      </div>
      {a && b && a === b ? <p className="text-xs text-muted-foreground">Choose two different scenarios.</p> : null}
      {cmp.error ? <ErrorState error={cmp.error} onRetry={() => void cmp.refetch()} /> : null}
      {cmp.isFetching && !cmp.data ? <Skeleton className="h-24" /> : null}
      {cmp.data ? (
        <div className="flex flex-col gap-3">
          <ul className="list-inside list-disc text-xs text-muted-foreground">
            {cmp.data.diffSummary.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <div className="grid grid-cols-2 gap-3">
            <ChampList label="Shared picks" ids={cmp.data.sharedPicks} />
            <ChampList label="Shared bans" ids={cmp.data.sharedBans} />
            <ChampList label={`Picks only in ${cmp.data.labels.a}`} ids={cmp.data.picksOnlyInA} />
            <ChampList label={`Picks only in ${cmp.data.labels.b}`} ids={cmp.data.picksOnlyInB} />
            <ChampList label={`Bans only in ${cmp.data.labels.a}`} ids={cmp.data.bansOnlyInA} />
            <ChampList label={`Bans only in ${cmp.data.labels.b}`} ids={cmp.data.bansOnlyInB} />
          </div>
          <div className="text-[11px] text-muted-foreground">{cmp.data.identicalSteps} identical step(s)</div>
        </div>
      ) : null}
    </div>
  );
}

export function ScenariosPanel({
  workspaceId,
  series,
  loaded,
  onLoad,
  onSaved,
  onDeleted,
}: {
  workspaceId: string;
  series: SeriesState | null;
  loaded: LoadedScenario | null;
  onLoad: (series: SeriesState, scenario: LoadedScenario) => void;
  onSaved: (scenario: LoadedScenario) => void;
  onDeleted: (id: string) => void;
}) {
  const canEdit = useCan("COACH");
  const scenarios = useDraftScenarios(workspaceId);
  const save = useSaveDraftScenario(workspaceId);
  const remove = useDeleteDraftScenario(workspaceId);
  const [saveOpen, setSaveOpen] = useState(false);
  const [asNew, setAsNew] = useState(false);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<DraftScenarioDto | null>(null);

  const openSave = (createNew: boolean) => {
    setAsNew(createNew);
    setName(createNew || !loaded ? "" : loaded.name);
    setNotes(createNew || !loaded ? "" : (loaded.notes ?? ""));
    setSaveOpen(true);
  };

  const submit = () => {
    if (!series) return;
    const id = asNew ? undefined : loaded?.id;
    save.mutate(
      { id, body: { name: name.trim(), notes: notes.trim() || null, state: serializeSeries(series) } },
      {
        onSuccess: (s) => {
          toast.success(id ? "Scenario updated" : "Scenario saved");
          setSaveOpen(false);
          onSaved({ id: s.id, name: s.name, notes: s.notes });
        },
        onError: (e) => toast.error(errorText(e)),
      },
    );
  };

  const load = (s: DraftScenarioDto) => {
    const parsed = parseSeries(s.state);
    if (!parsed.ok) {
      toast.error(`Cannot load "${s.name}": ${parsed.error.message}`);
      return;
    }
    onLoad(parsed.value, { id: s.id, name: s.name, notes: s.notes });
    toast.success(`Loaded "${s.name}"`);
  };

  const saveButton = (label: string, createNew: boolean) => {
    const disabled = !canEdit || !series;
    const btn = (
      <Button size="sm" variant={createNew ? "secondary" : "default"} disabled={disabled} onClick={() => openSave(createNew)}>
        <Save /> {label}
      </Button>
    );
    return disabled ? (
      <Tooltip>
        <TooltipTrigger asChild>
          <span tabIndex={0}>{btn}</span>
        </TooltipTrigger>
        <TooltipContent>{!canEdit ? "Saving scenarios requires the Coach role or higher." : "Start a series first."}</TooltipContent>
      </Tooltip>
    ) : (
      btn
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Scenarios</CardTitle>
        <CardDescription>{loaded ? `Editing “${loaded.name}”` : "Save drafts to revisit, share and compare."}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          {saveButton(loaded ? "Update" : "Save", false)}
          {loaded ? saveButton("Save as new", true) : null}
        </div>

        {scenarios.error ? (
          <ErrorState error={scenarios.error} onRetry={() => void scenarios.refetch()} />
        ) : !scenarios.data ? (
          <Skeleton className="h-24" />
        ) : scenarios.data.length === 0 ? (
          <EmptyState className="py-8" title="No saved scenarios" description="Saved drafts appear here. They are validated by the draft engine before being stored." />
        ) : (
          <ul className="flex flex-col divide-y divide-border/60 rounded-lg border border-border/70">
            {scenarios.data.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                <div className="min-w-0">
                  <div className="truncate text-sm">{s.name}</div>
                  <div className="text-[11px] text-muted-foreground">Updated {formatDate(s.updatedAt, true)}</div>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button size="icon" variant="ghost" aria-label={`Load ${s.name}`} onClick={() => load(s)}>
                    <FolderOpen />
                  </Button>
                  {canEdit ? (
                    <Button size="icon" variant="ghost" aria-label={`Delete ${s.name}`} onClick={() => setConfirmDelete(s)}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}

        {scenarios.data && scenarios.data.length >= 2 ? <ComparePanel workspaceId={workspaceId} scenarios={scenarios.data} /> : null}
      </CardContent>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{!asNew && loaded ? "Update scenario" : "Save scenario"}</DialogTitle>
            <DialogDescription>The API replays every action through the draft engine and rejects illegal drafts.</DialogDescription>
          </DialogHeader>
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="scenario-name">Name</Label>
              <Input id="scenario-name" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="scenario-notes">Notes</Label>
              <Textarea id="scenario-notes" maxLength={4000} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setSaveOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim() || save.isPending}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete !== null} onOpenChange={(o) => !o && setConfirmDelete(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete scenario?</DialogTitle>
            <DialogDescription>“{confirmDelete?.name}” will be permanently deleted for everyone in this workspace.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={remove.isPending}
              onClick={() => {
                const target = confirmDelete;
                if (!target) return;
                remove.mutate(target.id, {
                  onSuccess: () => {
                    toast.success("Scenario deleted");
                    setConfirmDelete(null);
                    onDeleted(target.id);
                  },
                  onError: (e) => toast.error(errorText(e)),
                });
              }}
            >
              {remove.isPending ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
