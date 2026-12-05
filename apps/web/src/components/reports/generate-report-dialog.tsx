"use client";
import { FileText, Loader2, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Switch } from "radix-ui";
import { toast } from "sonner";
import { describeApiError } from "@/components/settings/errors";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useTeams } from "@/lib/hooks/queries";
import { useAiStatus, useCreateReport } from "@/lib/hooks/reports";
import { cn } from "@/lib/utils";

export function GenerateReportDialog({ workspaceId, defaultTeamId }: { workspaceId: string; defaultTeamId?: string }) {
  const router = useRouter();
  const teams = useTeams(workspaceId);
  const ai = useAiStatus(workspaceId);
  const create = useCreateReport(workspaceId);
  const [open, setOpen] = useState(false);
  const [teamId, setTeamId] = useState<string | undefined>(defaultTeamId);
  const [lastN, setLastN] = useState("");
  const [patches, setPatches] = useState<string[]>([]);
  const [includeAi, setIncludeAi] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const team = teams.data?.find((t) => t.id === teamId);
  const aiAvailable = ai.data?.available === true;
  const lastNValue = lastN.trim() === "" ? undefined : Number(lastN);
  const lastNInvalid = lastNValue !== undefined && (!Number.isInteger(lastNValue) || lastNValue < 1 || lastNValue > 500);

  const submit = () => {
    if (!teamId) {
      setFormError("Choose the team to scout.");
      return;
    }
    if (lastNInvalid) {
      setFormError("Last N games must be a whole number between 1 and 500.");
      return;
    }
    setFormError(null);
    create.mutate(
      { teamId, includeAiSummary: includeAi && aiAvailable, patches, lastN: lastNValue },
      {
        onSuccess: (report) => {
          toast.success("Report generated", { description: report.title });
          setOpen(false);
          router.push(`/w/${workspaceId}/reports/${report.id}`);
        },
        onError: (e) => setFormError(describeApiError(e, "Could not generate the report.")),
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !create.isPending && setOpen(o)}>
      <DialogTrigger asChild>
        <Button>
          <FileText /> Generate report
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Generate scouting report</DialogTitle>
          <DialogDescription>Built from deterministic analytics over the selected window. Every figure carries its sample size.</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-team">Team</Label>
            <Select
              value={teamId}
              onValueChange={(v) => {
                setTeamId(v);
                setPatches([]);
              }}
              disabled={create.isPending}
            >
              <SelectTrigger id="report-team" aria-label="Team">
                <SelectValue placeholder={teams.isPending ? "Loading teams…" : "Select a team"} />
              </SelectTrigger>
              <SelectContent>
                {(teams.data ?? []).map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name} · {t.games} games
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {teams.data && teams.data.length === 0 ? <p className="text-xs text-muted-foreground">No teams yet — import match data first.</p> : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="report-lastn">Last N games (optional)</Label>
            <Input id="report-lastn" inputMode="numeric" placeholder="All games" value={lastN} onChange={(e) => setLastN(e.target.value)} aria-invalid={lastNInvalid} disabled={create.isPending} />
          </div>

          {team && team.patches.length > 0 ? (
            <fieldset className="flex flex-col gap-1.5">
              <legend className="mb-1.5 text-xs font-medium text-muted-foreground">Patches (optional, none = all)</legend>
              <div className="flex flex-wrap gap-1.5">
                {team.patches.map((p) => {
                  const on = patches.includes(p);
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={on}
                      disabled={create.isPending}
                      onClick={() => setPatches((cur) => (on ? cur.filter((x) => x !== p) : [...cur, p]))}
                      className={cn(
                        "tabular rounded-md border px-2 py-1 text-xs transition-colors focus-visible:ring-2 focus-visible:ring-ring outline-none",
                        on ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {p}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          ) : null}

          <div className="flex items-start justify-between gap-3 rounded-lg border border-border bg-card/60 p-3">
            <div>
              <Label htmlFor="report-ai" className="flex items-center gap-1.5 text-foreground">
                <Sparkles className="size-3.5 text-primary" /> Include AI executive summary
              </Label>
              <p className="mt-1 text-xs text-muted-foreground">
                {ai.isPending
                  ? "Checking AI availability…"
                  : aiAvailable
                    ? "Claude writes a summary that may only cite this report's evidence."
                    : (ai.data?.reason ?? "The AI coach is unavailable.")}
              </p>
            </div>
            <Switch.Root
              id="report-ai"
              checked={includeAi && aiAvailable}
              onCheckedChange={setIncludeAi}
              disabled={!aiAvailable || create.isPending}
              className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full border border-border bg-muted transition-colors data-[state=checked]:border-primary/60 data-[state=checked]:bg-primary/80 disabled:opacity-40 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Switch.Thumb className="block size-4 translate-x-0.5 rounded-full bg-foreground shadow transition-transform data-[state=checked]:translate-x-[18px] data-[state=checked]:bg-primary-foreground" />
            </Switch.Root>
          </div>

          {formError ? (
            <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              {formError}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)} disabled={create.isPending}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={create.isPending || !teamId}>
            {create.isPending ? <Loader2 className="animate-spin" /> : null}
            {create.isPending ? (includeAi && aiAvailable ? "Analysing & writing…" : "Computing analytics…") : "Generate"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
