"use client";
import { ArrowRight, Database, FileText, Swords, Target, Upload } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useMemo } from "react";
import { DemoBadge } from "@/components/badges";
import { EChart, axisStyle, baseTooltip, chartTheme } from "@/components/charts/echart";
import { MatchRow } from "@/components/match-row";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { CardsSkeleton, EmptyState, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate, pct } from "@/lib/format";
import { useOverview, useTeams } from "@/lib/hooks/queries";
import { comparePatch } from "@/lib/patch";

function Kpi({ label, value, hint, delay }: { label: string; value: string; hint?: string; delay: number }) {
  return (
    <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.2, delay }}>
      <Card className="h-full">
        <CardContent className="pt-5">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="tabular mt-2 text-3xl font-semibold tracking-tight">{value}</div>
          {hint ? <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div> : null}
        </CardContent>
      </Card>
    </motion.div>
  );
}

function CoverageBar({ label, n, total }: { label: string; n: number; total: number }) {
  const ratio = total ? n / total : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular">
          {n}/{total} <span className="text-muted-foreground">({pct(n, total)})</span>
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${ratio * 100}%` }} transition={{ duration: 0.5 }} />
      </div>
    </div>
  );
}



export default function OverviewPage() {
  const ws = useCurrentWorkspace();
  const canImport = useCan("ANALYST");
  const overview = useOverview(ws.id);
  const teams = useTeams(ws.id);

  const patchOption = useMemo(() => {
    const patches = [...(overview.data?.coverage.patches ?? [])].sort((a, b) => comparePatch(a.patch, b.patch));
    return {
      grid: { left: 36, right: 12, top: 16, bottom: 28 },
      tooltip: { ...baseTooltip, trigger: "axis" },
      xAxis: { type: "category", data: patches.map((p) => p.patch), ...axisStyle, splitLine: { show: false } },
      yAxis: { type: "value", minInterval: 1, ...axisStyle },
      series: [{ type: "bar", name: "Games", data: patches.map((p) => p.games), barWidth: "45%", itemStyle: { color: chartTheme.lime, borderRadius: [4, 4, 0, 0] } }],
    };
  }, [overview.data]);

  if (overview.error) return <ErrorState error={overview.error} onRetry={() => void overview.refetch()} />;

  const o = overview.data;
  return (
    <div>
      <PageHeader
        eyebrow={<>Executive overview {o?.containsDemoData ? <DemoBadge /> : null}</>}
        title={ws.name}
        description="What data this workspace holds, how complete it is, and where to go next."
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link href={`/w/${ws.id}/opponents`}>
                <Target /> Scout an opponent
              </Link>
            </Button>
            <Button asChild>
              <Link href={`/w/${ws.id}/draft`}>
                <Swords /> Open draft studio
              </Link>
            </Button>
          </>
        }
      />

      {!o ? (
        <CardsSkeleton />
      ) : o.counts.matches === 0 ? (
        <EmptyState
          icon={<Database className="size-5" />}
          title="No match data yet"
          description="Import your own matches (JSON or CSV) or load the clearly-labelled synthetic demo dataset to explore Nexus IQ."
          action={
            canImport ? (
              <Button asChild>
                <Link href={`/w/${ws.id}/data`}>
                  <Upload /> Go to data import
                </Link>
              </Button>
            ) : (
              <p className="text-xs text-muted-foreground">Ask an analyst or admin to import data.</p>
            )
          }
        />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Matches" value={o.counts.matches.toLocaleString()} hint={`${formatDate(o.coverage.firstPlayedAt)} → ${formatDate(o.coverage.lastPlayedAt)}`} delay={0} />
            <Kpi label="Teams" value={String(o.counts.teams)} hint={`${o.counts.tournaments} tournament${o.counts.tournaments === 1 ? "" : "s"}`} delay={0.04} />
            <Kpi label="Players" value={String(o.counts.players)} delay={0.08} />
            <Kpi
              label="Open data-quality issues"
              value={String(o.openIssues.errors + o.openIssues.warnings)}
              hint={`${o.openIssues.errors} errors · ${o.openIssues.warnings} warnings`}
              delay={0.12}
            />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Games by patch</CardTitle>
                <CardDescription>Distribution of imported games across game versions.</CardDescription>
              </CardHeader>
              <CardContent>
                <EChart option={patchOption} className="h-56" ariaLabel={`Games by patch: ${o.coverage.patches.map((p) => `${p.patch} ${p.games}`).join(", ")}`} />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Data coverage</CardTitle>
                <CardDescription>Metrics that need these inputs report reduced coverage.</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-4">
                <CoverageBar label="Full draft order" n={o.coverage.withDraft} total={o.counts.matches} />
                <CoverageBar label="Gold timelines" n={o.coverage.withGoldTimeline} total={o.counts.matches} />
                <CoverageBar label="Objective & kill events" n={o.coverage.withEvents} total={o.counts.matches} />
                {o.lastImport ? (
                  <div className="rounded-lg border border-border bg-background/40 p-3 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground">Last import</span>
                      <Badge variant={o.lastImport.status === "COMPLETED" ? "default" : o.lastImport.status === "FAILED" ? "destructive" : "secondary"}>{o.lastImport.status.replaceAll("_", " ")}</Badge>
                    </div>
                    <div className="mt-1.5 truncate">{o.lastImport.fileName}</div>
                    <div className="text-muted-foreground">{formatDate(o.lastImport.createdAt, true)}</div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <SectionTitle aside={<Link className="text-xs text-primary hover:underline" href={`/w/${ws.id}/matches`}>All matches</Link>}>Recent matches</SectionTitle>
              <Card>
                <CardContent className="p-2">
                  {o.recentMatches.map((m) => (
                    <MatchRow key={m.id} m={m} workspaceId={ws.id} />
                  ))}
                </CardContent>
              </Card>
            </div>
            <div className="lg:col-span-2">
              <SectionTitle aside={<Link className="text-xs text-primary hover:underline" href={`/w/${ws.id}/opponents`}>All teams</Link>}>Teams</SectionTitle>
              <Card>
                <CardContent className="p-2">
                  {teams.isPending ? (
                    <Skeleton className="h-60" />
                  ) : teams.error ? (
                    <ErrorState error={teams.error} onRetry={() => void teams.refetch()} />
                  ) : (
                    [...(teams.data ?? [])]
                      .sort((a, b) => b.wins / Math.max(1, b.games) - a.wins / Math.max(1, a.games))
                      .map((t) => (
                        <Link key={t.id} href={`/w/${ws.id}/opponents/${t.id}`} className="flex items-center justify-between rounded-lg px-3 py-2.5 hover:bg-accent/50">
                          <span className="text-sm">{t.name}</span>
                          <span className="tabular text-xs text-muted-foreground">
                            {t.wins}–{t.losses} <span className="ml-2 text-foreground">{pct(t.wins, t.games)}</span>
                          </span>
                        </Link>
                      ))
                  )}
                </CardContent>
              </Card>
              <Card className="mt-4">
                <CardContent className="flex items-center justify-between gap-3 pt-5">
                  <div>
                    <div className="text-sm font-medium">Brief the staff</div>
                    <div className="text-xs text-muted-foreground">Generate an evidence-backed scouting report.</div>
                  </div>
                  <Button variant="secondary" size="sm" asChild>
                    <Link href={`/w/${ws.id}/reports`}>
                      <FileText /> Reports <ArrowRight />
                    </Link>
                  </Button>
                </CardContent>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
