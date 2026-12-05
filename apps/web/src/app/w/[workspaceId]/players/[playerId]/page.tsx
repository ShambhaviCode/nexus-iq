"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DemoBadge, ResultBadge, SideBadge } from "@/components/badges";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { CardsSkeleton, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate, formatDuration, formatMetric, pct } from "@/lib/format";
import { usePlayer } from "@/lib/hooks/queries";

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="tabular mt-1.5 text-2xl font-semibold">{value}</div>
        {hint ? <div className="mt-1 text-[11px] text-muted-foreground">{hint}</div> : null}
      </CardContent>
    </Card>
  );
}

export default function PlayerPage() {
  const ws = useCurrentWorkspace();
  const { playerId } = useParams<{ playerId: string }>();
  const player = usePlayer(ws.id, playerId);

  if (player.error) return <ErrorState error={player.error} onRetry={() => void player.refetch()} />;
  const p = player.data;
  return (
    <div>
      {p?.team ? (
        <Link href={`/w/${ws.id}/opponents/${p.team.id}`} className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-3.5" /> {p.team.name}
        </Link>
      ) : null}
      <PageHeader
        eyebrow={
          <>
            Player profile {p ? <Badge variant="secondary">{p.primaryRole}</Badge> : null} {p?.isDemo ? <DemoBadge /> : null}
          </>
        }
        title={p?.handle ?? "…"}
        description={p ? `${p.games} games recorded${p.team ? ` · currently ${p.team.name}` : ""}. Averages are aggregated over all recorded games.` : null}
      />
      {!p ? (
        <CardsSkeleton />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Stat label="Win rate" value={formatMetric(p.averages.winRate, "ratio")} hint={`n=${p.averages.games}`} />
            <Stat label="KDA" value={formatMetric(p.averages.kda, "number")} />
            <Stat label="CS / min" value={formatMetric(p.averages.csPerMinute, "per_minute")} />
            <Stat label="Damage / min" value={p.averages.damagePerMinute === null ? "—" : Math.round(p.averages.damagePerMinute).toLocaleString()} />
            <Stat label="Vision / min" value={formatMetric(p.averages.visionPerMinute, "per_minute")} />
          </div>
          <div className="mt-2 grid gap-4 lg:grid-cols-3">
            <div>
              <SectionTitle>Champion pool</SectionTitle>
              <Card>
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Champion</TableHead>
                      <TableHead className="text-right">Games</TableHead>
                      <TableHead className="text-right">Win</TableHead>
                      <TableHead className="text-right">KDA</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.championPool.map((c) => (
                      <TableRow key={c.champion}>
                        <TableCell className="font-medium">{c.champion}</TableCell>
                        <TableCell className="text-right">{c.games}</TableCell>
                        <TableCell className="text-right">{pct(c.wins, c.games)}</TableCell>
                        <TableCell className="text-right text-muted-foreground">{formatMetric(c.kda, "number")}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </div>
            <div className="lg:col-span-2">
              <SectionTitle>Recent games</SectionTitle>
              <Card>
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Date</TableHead>
                      <TableHead>Opponent</TableHead>
                      <TableHead>Side</TableHead>
                      <TableHead>Champion</TableHead>
                      <TableHead>Result</TableHead>
                      <TableHead className="text-right">K / D / A</TableHead>
                      <TableHead className="text-right">CS</TableHead>
                      <TableHead className="text-right">Length</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {p.recentGames.map((g) => (
                      <TableRow key={g.matchId}>
                        <TableCell className="text-muted-foreground">
                          <Link className="hover:text-primary" href={`/w/${ws.id}/matches/${g.matchId}`}>
                            {formatDate(g.playedAt)}
                          </Link>
                        </TableCell>
                        <TableCell>{g.opponent}</TableCell>
                        <TableCell>
                          <SideBadge side={g.side} />
                        </TableCell>
                        <TableCell>{g.champion}</TableCell>
                        <TableCell>
                          <ResultBadge won={g.won} />
                        </TableCell>
                        <TableCell className="text-right">
                          {g.kills} / {g.deaths} / {g.assists}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">{g.cs ?? "—"}</TableCell>
                        <TableCell className="text-right text-muted-foreground">{formatDuration(g.durationSeconds)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
