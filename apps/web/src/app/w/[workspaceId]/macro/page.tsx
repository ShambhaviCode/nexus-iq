"use client";
import type { MetricResult } from "@nexus/shared";
import { BarChart3 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import { GoldCurveChart } from "@/components/charts/gold-curve";
import { ObjectiveTimingChart } from "@/components/charts/objective-timings";
import { chartTheme } from "@/components/charts/echart";
import { MetricTable } from "@/components/metric";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { BlockSkeleton, EmptyState, ErrorState } from "@/components/states";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { formatMetric } from "@/lib/format";
import { useCompare, useMacro, useTeams } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";

/** Units where "higher is better" is meaningful for a delta colour (ratios and gold only). */
const COMPARABLE = new Set(["ratio", "gold"]);

function ComparisonTable({ a, b, nameA, nameB }: { a: MetricResult[]; b: MetricResult[]; nameA: string; nameB: string }) {
  const rows = a.flatMap((ma) => {
    const mb = b.find((x) => x.metricId === ma.metricId);
    return mb ? [{ a: ma, b: mb }] : [];
  });
  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Metric</TableHead>
            <TableHead className="text-right text-side-blue">{nameA}</TableHead>
            <TableHead className="text-center">Edge</TableHead>
            <TableHead className="text-side-red">{nameB}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ a: ma, b: mb }) => {
            const canCompare = COMPARABLE.has(ma.unit) && ma.value !== null && mb.value !== null && !ma.metricId.includes("throw");
            const lead = canCompare ? (ma.value ?? 0) - (mb.value ?? 0) : 0;
            return (
              <TableRow key={ma.metricId}>
                <TableCell>
                  <div className="text-sm">{ma.label}</div>
                  <div className="text-[10px] text-muted-foreground">
                    n={ma.sampleSize} / {mb.sampleSize}
                  </div>
                </TableCell>
                <TableCell className={cn("text-right font-semibold", lead > 0 && "text-primary", ma.confidence === "low" && "text-muted-foreground")}>{formatMetric(ma.value, ma.unit)}</TableCell>
                <TableCell className="text-center">
                  {canCompare && lead !== 0 ? (
                    <span className={cn("inline-block h-1.5 w-10 rounded-full", lead > 0 ? "bg-side-blue" : "bg-side-red")} aria-label={lead > 0 ? `${nameA} ahead` : `${nameB} ahead`} />
                  ) : (
                    <span className="text-muted-foreground">·</span>
                  )}
                </TableCell>
                <TableCell className={cn("font-semibold", lead < 0 && "text-primary", mb.confidence === "low" && "text-muted-foreground")}>{formatMetric(mb.value, mb.unit)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function MacroView() {
  const ws = useCurrentWorkspace();
  const router = useRouter();
  const params = useSearchParams();
  const teams = useTeams(ws.id);
  const teamA = params.get("teamA") ?? teams.data?.[0]?.id;
  const teamB = params.get("teamB") ?? undefined;
  const macroA = useMacro(ws.id, teamA, {});
  const macroB = useMacro(ws.id, teamB, {});
  const compare = useCompare(ws.id, teamA, teamB, {});
  const name = (id: string | undefined) => teams.data?.find((t) => t.id === id)?.name ?? "—";

  const set = (key: "teamA" | "teamB", value: string | undefined) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key === "teamA" && !next.get("teamA") && teamA) next.set("teamA", teamA);
    router.replace(`/w/${ws.id}/macro?${next.toString()}`);
  };

  const nameB = name(teamB);
  const compareCurve = useMemo(() => (macroB.data ? { name: nameB, curve: macroB.data.goldDiffCurve, color: chartTheme.red } : undefined), [macroB.data, nameB]);

  if (teams.error) return <ErrorState error={teams.error} onRetry={() => void teams.refetch()} />;
  if (teams.data && teams.data.length === 0)
    return (
      <EmptyState
        icon={<BarChart3 className="size-5" />}
        title="No teams to analyse"
        description={
          <>
            Import match data first.{" "}
            <Link className="text-primary hover:underline" href={`/w/${ws.id}/data`}>
              Go to data
            </Link>
          </>
        }
      />
    );

  return (
    <div>
      <PageHeader eyebrow="Macro analytics" title="Tempo, gold and objectives" description="How a team builds and converts leads over time — and how it stacks up against an opponent. All curves are means with 95% confidence intervals." />
      <div className="mb-6 flex flex-wrap items-center gap-3">
        {!teams.data ? (
          <Skeleton className="h-9 w-80" />
        ) : (
          <>
            <Select value={teamA} onValueChange={(v) => set("teamA", v)}>
              <SelectTrigger className="w-56 border-side-blue/40" aria-label="Primary team">
                <SelectValue placeholder="Team" />
              </SelectTrigger>
              <SelectContent>
                {teams.data.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <span className="text-xs text-muted-foreground">compare with</span>
            <Select value={teamB ?? "none"} onValueChange={(v) => set("teamB", v === "none" ? undefined : v)}>
              <SelectTrigger className="w-56 border-side-red/40" aria-label="Comparison team">
                <SelectValue placeholder="No comparison" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No comparison</SelectItem>
                {teams.data
                  .filter((t) => t.id !== teamA)
                  .map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </>
        )}
      </div>

      {macroA.error ? (
        <ErrorState error={macroA.error} onRetry={() => void macroA.refetch()} />
      ) : !macroA.data ? (
        <BlockSkeleton className="h-96" />
      ) : (
        <>
          <div className="grid gap-4 xl:grid-cols-5">
            <Card className="xl:col-span-3">
              <CardHeader>
                <CardTitle>Gold difference curve</CardTitle>
                <CardDescription>
                  <span className="text-primary">{name(teamA)}</span> mean lead per minute{teamB ? <> vs <span className="text-side-red">{name(teamB)}</span></> : null}. Shaded: 95% CI for {name(teamA)}.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <GoldCurveChart curve={macroA.data.goldDiffCurve} compare={compareCurve} height="h-80" />
              </CardContent>
            </Card>
            <Card className="xl:col-span-2">
              <CardHeader>
                <CardTitle>First-objective timing</CardTitle>
                <CardDescription>Interquartile range (bar) and median (dot) of when each objective is first taken in {name(teamA)}&apos;s games.</CardDescription>
              </CardHeader>
              <CardContent>
                <ObjectiveTimingChart timings={macroA.data.objectiveTimings} />
              </CardContent>
            </Card>
          </div>
          <SectionTitle>Match phases — {name(teamA)}</SectionTitle>
          <div className="grid gap-4 lg:grid-cols-3">
            {macroA.data.phases.map((p) => (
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
      )}

      {teamB ? (
        <>
          <SectionTitle>
            Head-to-head comparison
          </SectionTitle>
          {compare.error ? (
            <ErrorState error={compare.error} onRetry={() => void compare.refetch()} />
          ) : !compare.data ? (
            <BlockSkeleton />
          ) : (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <ComparisonTable a={compare.data.teams[0]?.metrics ?? []} b={compare.data.teams[1]?.metrics ?? []} nameA={name(teamA)} nameB={name(teamB)} />
              </div>
              <Card>
                <CardHeader>
                  <CardTitle>Direct meetings</CardTitle>
                  <CardDescription>Games where these teams played each other.</CardDescription>
                </CardHeader>
                <CardContent>
                  {compare.data.headToHead.games === 0 ? (
                    <p className="text-sm text-muted-foreground">They have not met in the imported data.</p>
                  ) : (
                    <>
                      <div className="tabular flex items-baseline justify-center gap-4 py-4 text-4xl font-semibold">
                        <span className="text-side-blue">{compare.data.headToHead.winsA}</span>
                        <span className="text-base text-muted-foreground">–</span>
                        <span className="text-side-red">{compare.data.headToHead.winsB}</span>
                      </div>
                      <div className="flex flex-col gap-1">
                        {compare.data.headToHead.matchIds.slice(0, 8).map((id, i) => (
                          <Link key={id} href={`/w/${ws.id}/matches/${id}`} className="rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground">
                            Meeting {i + 1} →
                          </Link>
                        ))}
                      </div>
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}

export default function MacroPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <MacroView />
    </Suspense>
  );
}
