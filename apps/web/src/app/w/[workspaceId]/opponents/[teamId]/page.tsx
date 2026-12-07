"use client";
import type { MetricResult, TeamMacroReport, TeamScoutingReport } from "@nexus/shared";
import { ArrowLeft, Bot, GitCompare, Sparkles } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { type WindowState, AnalysisWindowControls } from "@/components/analysis-window";
import { DemoBadge, ResultBadge, SideBadge } from "@/components/badges";
import { ChampionUsageChart } from "@/components/charts/champion-usage";
import { GoldCurveChart } from "@/components/charts/gold-curve";
import { MetricGrid, MetricTable, metricsWithPrefix, pickMetrics } from "@/components/metric";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { BlockSkeleton, CardsSkeleton, EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { ApiError } from "@/lib/api/client";
import { formatDate, formatDuration, formatMetric } from "@/lib/format";
import { useMacro, useScouting, useTeam } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";
import { patchSummary } from "@/lib/patch";

const HEADLINE = [
  "results.win_rate",
  "results.win_rate_blue",
  "results.win_rate_red",
  "economy.gold_diff_at_15",
  "objectives.first_dragon_rate",
  "objectives.dragon_share",
  "economy.comeback_rate",
  "tempo.avg_duration_wins",
];

/**
 * Deterministic "standouts": the team's own high-confidence ratio metrics furthest from 50%.
 * A ranking of computed values — no new statistics are derived.
 */
function standouts(metrics: MetricResult[]): MetricResult[] {
  return metrics
    .filter((m) => m.unit === "ratio" && m.value !== null && m.confidence === "high" && m.metricId.startsWith("objectives."))
    .sort((a, b) => Math.abs((b.value ?? 0.5) - 0.5) - Math.abs((a.value ?? 0.5) - 0.5))
    .slice(0, 3);
}

function FormStrip({ matches, workspaceId }: { matches: TeamScoutingReport["recentMatches"]; workspaceId: string }) {
  const last = [...matches].sort((a, b) => b.playedAt.localeCompare(a.playedAt)).slice(0, 10).reverse();
  return (
    <div className="flex items-center gap-1" aria-label="Recent form, oldest to newest">
      {last.map((m) => (
        <Link
          key={m.matchId}
          href={`/w/${workspaceId}/matches/${m.matchId}`}
          title={`${m.won ? "Win" : "Loss"} vs ${m.opponent} (${m.side.toLowerCase()} side)`}
          className={cn("flex size-6 items-center justify-center rounded text-[10px] font-bold transition-transform hover:scale-110", m.won ? "bg-primary/90 text-primary-foreground" : "bg-muted text-muted-foreground")}
        >
          {m.won ? "W" : "L"}
        </Link>
      ))}
    </div>
  );
}

function OverviewTab({ s, workspaceId }: { s: TeamScoutingReport; workspaceId: string }) {
  const outs = standouts(s.metrics);
  return (
    <>
      <MetricGrid metrics={pickMetrics(s.metrics, HEADLINE)} />
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="size-4 text-primary" /> Standout tendencies
            </CardTitle>
            <CardDescription>High-confidence objective metrics furthest from an even split. Ranked, not inferred.</CardDescription>
          </CardHeader>
          <CardContent>
            {outs.length === 0 ? (
              <p className="text-sm text-muted-foreground">No objective metric reaches high confidence in this window (needs ≥10 games and ≥90% data coverage).</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {outs.map((m) => (
                  <li key={m.metricId} className="flex items-center gap-4">
                    <span className={cn("tabular w-16 text-right text-xl font-semibold", (m.value ?? 0) >= 0.5 ? "text-primary" : "text-side-red")}>{formatMetric(m.value, m.unit)}</span>
                    <div className="flex-1">
                      <div className="text-sm">{m.label}</div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className={cn("h-full rounded-full", (m.value ?? 0) >= 0.5 ? "bg-primary" : "bg-side-red/80")} style={{ width: `${(m.value ?? 0) * 100}%` }} />
                      </div>
                    </div>
                    <span className="tabular text-[11px] text-muted-foreground">n={m.sampleSize}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Recent form</CardTitle>
            <CardDescription>Last 10 games in the window, oldest → newest.</CardDescription>
          </CardHeader>
          <CardContent>
            <FormStrip matches={s.recentMatches} workspaceId={workspaceId} />
            <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Window</div>
                <div className="tabular mt-1 text-base font-semibold">{s.window.games} games</div>
              </div>
              <div className="rounded-lg border border-border p-3">
                <div className="text-muted-foreground">Patches</div>
                <div className="mt-1 truncate text-base font-semibold">{patchSummary(s.window.patches) || "—"}</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </>
  );
}

function ObjectivesTab({ s, macro }: { s: TeamScoutingReport; macro: TeamMacroReport | undefined }) {
  return (
    <>
      <MetricGrid metrics={metricsWithPrefix(s.metrics, "objectives")} />
      <SectionTitle>First-objective timings</SectionTitle>
      {!macro ? (
        <BlockSkeleton className="h-40" />
      ) : (
        <Card>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Objective</TableHead>
                <TableHead className="text-right">Median</TableHead>
                <TableHead className="text-right">P25 – P75</TableHead>
                <TableHead className="text-right">Control rate</TableHead>
                <TableHead className="text-right">Games</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {macro.objectiveTimings.map((o) => (
                <TableRow key={o.type}>
                  <TableCell className="font-medium capitalize">{o.type.toLowerCase().replaceAll("_", " ")}</TableCell>
                  <TableCell className="text-right">{o.medianSeconds === null ? "—" : formatDuration(o.medianSeconds)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">
                    {o.p25 === null || o.p75 === null ? "—" : `${formatDuration(o.p25)} – ${formatDuration(o.p75)}`}
                  </TableCell>
                  <TableCell className="text-right">{formatMetric(o.controlRate, "ratio")}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{o.n}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}
    </>
  );
}

function GoldTab({ s, macro }: { s: TeamScoutingReport; macro: TeamMacroReport | undefined }) {
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Gold difference by minute</CardTitle>
          <CardDescription>Mean team gold lead (positive = ahead) with 95% confidence band. Games without gold timelines are excluded.</CardDescription>
        </CardHeader>
        <CardContent>{macro ? <GoldCurveChart curve={macro.goldDiffCurve} /> : <BlockSkeleton className="h-72" />}</CardContent>
      </Card>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div>
          <SectionTitle>Economy</SectionTitle>
          <MetricTable metrics={metricsWithPrefix(s.metrics, "economy")} />
        </div>
        <div>
          <SectionTitle>Tempo</SectionTitle>
          <MetricTable metrics={metricsWithPrefix(s.metrics, "tempo")} />
        </div>
      </div>
      {macro ? (
        <>
          <SectionTitle>Game phases</SectionTitle>
          <div className="grid gap-4 lg:grid-cols-3">
            {macro.phases.map((p) => (
              <Card key={p.phase}>
                <CardHeader>
                  <CardTitle className="capitalize">{p.phase} game</CardTitle>
                  <CardDescription>{p.definition}</CardDescription>
                </CardHeader>
                <CardContent className="pt-3">
                  <MetricTable metrics={p.metrics} />
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      ) : null}
    </>
  );
}

function PlayersTab({ s, workspaceId }: { s: TeamScoutingReport; workspaceId: string }) {
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {s.players.map((p) => (
        <Card key={`${p.handle}-${p.role}`}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-base">
                {p.playerId ? (
                  <Link className="hover:text-primary" href={`/w/${workspaceId}/players/${p.playerId}`}>
                    {p.handle}
                  </Link>
                ) : (
                  p.handle
                )}
              </CardTitle>
              <Badge variant="secondary">{p.role}</Badge>
            </div>
            <CardDescription>{p.games} games in window</CardDescription>
          </CardHeader>
          <CardContent className="pt-3">
            <div className="grid grid-cols-3 gap-2">
              {p.metrics.slice(0, 6).map((m) => (
                <div key={m.metricId} className="rounded-lg border border-border/70 bg-background/40 p-2">
                  <div className="truncate text-[10px] text-muted-foreground" title={m.label}>
                    {m.label}
                  </div>
                  <div className={cn("tabular text-sm font-semibold", m.confidence === "low" && "text-muted-foreground")}>{formatMetric(m.value, m.unit)}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {p.championPool.slice(0, 5).map((c) => (
                <Badge key={c.champion} variant="outline" className="gap-1.5">
                  {c.champion} <span className="tabular text-muted-foreground">{c.wins}/{c.games}</span>
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function CountList({ title, items, empty }: { title: string; items: { champion: string; count: number }[]; empty: string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {items.length === 0 ? <p className="text-sm text-muted-foreground">{empty}</p> : null}
        {items.slice(0, 8).map((i) => (
          <div key={i.champion} className="flex items-center gap-3 text-sm">
            <span className="w-24 truncate">{i.champion}</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-primary/80" style={{ width: `${(i.count / max) * 100}%` }} />
            </div>
            <span className="tabular w-6 text-right text-xs text-muted-foreground">{i.count}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function DraftTab({ s }: { s: TeamScoutingReport }) {
  return (
    <>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Champion usage</CardTitle>
            <CardDescription>Most-picked champions in the window, split by result.</CardDescription>
          </CardHeader>
          <CardContent>{s.champions.length ? <ChampionUsageChart champions={s.champions} /> : <p className="text-sm text-muted-foreground">No picks recorded.</p>}</CardContent>
        </Card>
        <div className="flex flex-col gap-4 lg:col-span-2">
          <CountList title="First-pick priority" items={s.draft.firstPickPriority} empty="Needs games with full draft order." />
          <CountList title="Banned against them" items={s.draft.bansAgainst} empty="No ban data." />
        </div>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <CountList title="Their bans" items={s.draft.bansBy} empty="No ban data." />
        <CountList title="Blue-side picks" items={s.draft.blueSidePicks} empty="No blue-side games." />
        <CountList title="Red-side picks" items={s.draft.redSidePicks} empty="No red-side games." />
      </div>
    </>
  );
}

function MatchesTab({ s, workspaceId, teamId }: { s: TeamScoutingReport; workspaceId: string; teamId: string }) {
  const rows = [...s.recentMatches].sort((a, b) => b.playedAt.localeCompare(a.playedAt));
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Date</TableHead>
            <TableHead>Opponent</TableHead>
            <TableHead>Side</TableHead>
            <TableHead>Result</TableHead>
            <TableHead className="text-right">Gold @15</TableHead>
            <TableHead className="text-right">Duration</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((m) => (
            <TableRow key={m.matchId}>
              <TableCell className="text-muted-foreground">{formatDate(m.playedAt)}</TableCell>
              <TableCell>
                <Link href={`/w/${workspaceId}/matches/${m.matchId}`} className="hover:text-primary">
                  {m.opponent}
                </Link>
              </TableCell>
              <TableCell>
                <SideBadge side={m.side} />
              </TableCell>
              <TableCell>
                <ResultBadge won={m.won} />
              </TableCell>
              <TableCell className={cn("text-right", (m.goldDiffAt15 ?? 0) > 0 ? "text-primary" : (m.goldDiffAt15 ?? 0) < 0 ? "text-side-red" : "")}>
                {formatMetric(m.goldDiffAt15 ?? null, "gold")}
              </TableCell>
              <TableCell className="text-right text-muted-foreground">{formatDuration(m.durationSeconds)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <div className="border-t border-border/60 p-3 text-right">
        <Link className="text-xs text-primary hover:underline" href={`/w/${workspaceId}/matches?teamId=${teamId}`}>
          Browse all matches for this team →
        </Link>
      </div>
    </Card>
  );
}

export default function TeamProfilePage() {
  const ws = useCurrentWorkspace();
  const canReport = useCan("COACH");
  const { teamId } = useParams<{ teamId: string }>();
  const [win, setWin] = useState<WindowState>({ patches: [] });
  const team = useTeam(ws.id, teamId);
  const scouting = useScouting(ws.id, teamId, win);
  const macro = useMacro(ws.id, teamId, win);

  if (team.error) return <ErrorState error={team.error} onRetry={() => void team.refetch()} />;
  const t = team.data;
  const emptyWindow = scouting.error instanceof ApiError && scouting.error.code === "NO_MATCHES_IN_WINDOW";

  return (
    <div>
      <Link href={`/w/${ws.id}/opponents`} className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> All teams
      </Link>
      <PageHeader
        eyebrow={<>Opponent profile {t?.isDemo ? <DemoBadge /> : null}</>}
        title={t?.name ?? "…"}
        description={
          t ? (
            <span className="tabular">
              {t.wins}–{t.losses} across {t.games} games · roster {t.roster.map((p) => p.handle).join(", ") || "—"}
            </span>
          ) : null
        }
        actions={
          <>
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/w/${ws.id}/macro?teamA=${teamId}`}>
                <GitCompare /> Compare
              </Link>
            </Button>
            <Button variant="secondary" size="sm" asChild>
              <Link href={`/w/${ws.id}/coach`}>
                <Bot /> Ask AI coach
              </Link>
            </Button>
            {canReport ? <GenerateReportDialog workspaceId={ws.id} defaultTeamId={teamId} /> : null}
          </>
        }
      />
      <div className="mb-5">{t ? <AnalysisWindowControls available={t.patches} value={win} onChange={setWin} /> : null}</div>

      {emptyWindow ? (
        <EmptyState title="No games in this window" description="Widen the patch selection or the number of games." />
      ) : scouting.error ? (
        <ErrorState error={scouting.error} onRetry={() => void scouting.refetch()} />
      ) : !scouting.data ? (
        <CardsSkeleton count={8} />
      ) : (
        <Tabs defaultValue="overview">
          <TabsList className="flex-wrap">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="objectives">Objectives</TabsTrigger>
            <TabsTrigger value="gold">Gold & tempo</TabsTrigger>
            <TabsTrigger value="players">Players</TabsTrigger>
            <TabsTrigger value="draft">Draft</TabsTrigger>
            <TabsTrigger value="matches">Matches</TabsTrigger>
          </TabsList>
          <div className={cn("transition-opacity", scouting.isFetching && "opacity-60")}>
            <TabsContent value="overview">
              <OverviewTab s={scouting.data} workspaceId={ws.id} />
            </TabsContent>
            <TabsContent value="objectives">
              <ObjectivesTab s={scouting.data} macro={macro.data} />
            </TabsContent>
            <TabsContent value="gold">
              <GoldTab s={scouting.data} macro={macro.data} />
            </TabsContent>
            <TabsContent value="players">
              <PlayersTab s={scouting.data} workspaceId={ws.id} />
            </TabsContent>
            <TabsContent value="draft">
              <DraftTab s={scouting.data} />
            </TabsContent>
            <TabsContent value="matches">
              <MatchesTab s={scouting.data} workspaceId={ws.id} teamId={teamId} />
            </TabsContent>
          </div>
        </Tabs>
      )}
    </div>
  );
}
