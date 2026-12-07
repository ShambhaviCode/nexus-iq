"use client";
import { type Result, type Role, type SeriesState, type Side, type TeamKey, applyAction, assignRole, clearRole, completeGame, createSeries, currentGame, startGame, undo } from "@nexus/draft-engine";
import { Swords } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ChampionGrid } from "@/components/draft/champion-grid";
import { DraftBoard } from "@/components/draft/draft-board";
import { draftUnavailable, toChampionIds } from "@/components/draft/draft-helpers";
import { FearlessPanel } from "@/components/draft/fearless-panel";
import { type IntelTarget, OpponentIntel, comfortPicks } from "@/components/draft/opponent-intel";
import { type LoadedScenario, ScenariosPanel } from "@/components/draft/scenarios-panel";
import { SeriesSetup, type SeriesSetupValue } from "@/components/draft/series-setup";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { useScouting, useTeams } from "@/lib/hooks/queries";

const DEFAULT_SETUP: SeriesSetupValue = {
  a: { name: "Our team", teamId: null },
  b: { name: "", teamId: null },
  format: "BO3",
  fearless: "HARD",
  firstBlue: "a",
};

export default function DraftStudioPage() {
  const ws = useCurrentWorkspace();
  const teams = useTeams(ws.id);
  const [setup, setSetup] = useState<SeriesSetupValue>(DEFAULT_SETUP);
  const [series, setSeries] = useState<SeriesState | null>(null);
  const [viewIndex, setViewIndex] = useState(0);
  const [loaded, setLoaded] = useState<LoadedScenario | null>(null);
  const [intelPick, setIntelPick] = useState<string | null>(null);

  /** Applies an engine transition; engine errors are surfaced verbatim. */
  const run = useCallback((result: Result<SeriesState>, follow?: (s: SeriesState) => void) => {
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setSeries(result.value);
    follow?.(result.value);
  }, []);

  const startSeries = () => {
    const created = createSeries({ format: setup.format, fearless: setup.fearless, teams: { a: { name: setup.a.name.trim() }, b: { name: setup.b.name.trim() } } });
    if (!created.ok) {
      toast.error(created.error.message);
      return;
    }
    run(startGame(created.value, { blueTeam: setup.firstBlue }), () => setViewIndex(0));
    setLoaded(null);
  };

  const select = (championId: string) => {
    if (!series) return;
    run(applyAction(series, championId));
  };

  const doUndo = useCallback(() => {
    if (series && currentGame(series)) run(undo(series));
  }, [series, run]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        doUndo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doUndo]);

  const actions = {
    undo: doUndo,
    complete: (winner: TeamKey) => series && run(completeGame(series, winner)),
    nextGame: (blueTeam: TeamKey) => series && run(startGame(series, { blueTeam }), (s) => setViewIndex(s.games.length - 1)),
    setRole: (gameIndex: number, side: Side, championId: string, role: Role | null) => {
      if (!series) return;
      if (role) {
        run(assignRole(series, gameIndex, side, championId, role));
        return;
      }
      const game = series.games[gameIndex];
      const current = game ? Object.entries(game.roles[side]).find(([, id]) => id === championId)?.[0] : undefined;
      const r = current === "TOP" || current === "JUNGLE" || current === "MID" || current === "BOTTOM" || current === "SUPPORT" ? current : undefined;
      if (r) run(clearRole(series, gameIndex, side, r));
    },
  };

  const onLoad = (s: SeriesState, scenario: LoadedScenario) => {
    setSeries(s);
    setViewIndex(Math.max(0, s.games.length - 1));
    setLoaded(scenario);
    const byName = (name: string) => teams.data?.find((t) => t.name.toLowerCase() === name.toLowerCase());
    const a = byName(s.config.teams.a.name);
    const b = byName(s.config.teams.b.name);
    setSetup({
      a: { name: s.config.teams.a.name, teamId: a?.id ?? null },
      b: { name: s.config.teams.b.name, teamId: b?.id ?? null },
      format: s.config.format,
      fearless: s.config.fearless,
      firstBlue: s.games[0]?.blueTeam ?? "a",
    });
  };

  // Intel targets: real workspace teams in this series (opponent first).
  const targets = useMemo<IntelTarget[]>(() => {
    const out: IntelTarget[] = [];
    for (const t of [setup.b, setup.a]) if (t.teamId) out.push({ teamId: t.teamId, name: t.name });
    return out;
  }, [setup.a, setup.b]);
  const target = targets.find((t) => t.teamId === intelPick) ?? targets[0] ?? null;
  const intel = useScouting(ws.id, target?.teamId, {});
  const comfortIds = useMemo(() => new Set(toChampionIds(comfortPicks(intel.data))), [intel.data]);
  const targetName = target?.name.trim().toLowerCase();
  const targetTeam = targetName && series
    ? targetName === series.config.teams.b.name.toLowerCase() ? "b" : targetName === series.config.teams.a.name.toLowerCase() ? "a" : null
    : null;
  const unavailable = draftUnavailable(series, targetTeam);

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Swords className="size-3.5" /> Draft studio
          </>
        }
        title="Fearless draft studio"
        description="Simulate full series with configurable formats and Fearless rules. Every pick and ban is validated by the rules engine; opponent tendencies come from your match data."
      />
      {teams.error ? <ErrorState className="mb-4" error={teams.error} onRetry={() => void teams.refetch()} /> : null}
      <SeriesSetup value={setup} teams={teams.data ?? []} onChange={setSetup} onStart={startSeries} hasSeries={series !== null} />

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {series ? (
            <>
              <DraftBoard series={series} viewIndex={viewIndex} onViewIndex={setViewIndex} actions={actions} />
              <Card>
                <CardHeader>
                  <CardTitle>Champions</CardTitle>
                </CardHeader>
                <CardContent>
                  <ChampionGrid series={series} comfortIds={comfortIds} onSelect={select} />
                </CardContent>
              </Card>
            </>
          ) : (
            <EmptyState
              icon={<Swords className="size-5" />}
              title="No series in progress"
              description="Set up the two teams, format and Fearless mode above, then press Start — or load a saved scenario."
            />
          )}
        </div>
        <div className="flex flex-col gap-6">
          <OpponentIntel workspaceId={ws.id} targets={targets} target={target} onTarget={(t) => setIntelPick(t.teamId)} unavailable={unavailable} />
          {series ? <FearlessPanel series={series} /> : null}
          <ScenariosPanel
            workspaceId={ws.id}
            series={series}
            loaded={loaded}
            onLoad={onLoad}
            onSaved={setLoaded}
            onDeleted={(id) => setLoaded((l) => (l?.id === id ? null : l))}
          />
        </div>
      </div>
    </>
  );
}
