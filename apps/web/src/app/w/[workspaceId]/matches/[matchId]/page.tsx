"use client";
import type { MatchDetail } from "@nexus/shared";
import { ArrowLeft, Database } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { DemoBadge } from "@/components/badges";
import { EventTimeline } from "@/components/charts/event-timeline";
import { MatchGoldChart } from "@/components/charts/match-gold";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { BlockSkeleton, ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { champ, formatDate, formatDuration } from "@/lib/format";
import { useMatch } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";

const STAT_LABELS: [string, string][] = [
  ["kills", "Kills"],
  ["towers", "Towers"],
  ["dragons", "Dragons"],
  ["voidGrubs", "Void grubs"],
  ["heralds", "Heralds"],
  ["barons", "Barons"],
  ["inhibitors", "Inhibitors"],
  ["totalGold", "Gold"],
];

function SideStats({ m }: { m: MatchDetail }) {
  const [blue, red] = m.sides;
  if (!blue || !red) return null;
  const val = (v: number | boolean | null | undefined) => (v === null || v === undefined ? "—" : typeof v === "boolean" ? (v ? "✓" : "—") : v.toLocaleString());
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="mb-3 grid grid-cols-[1fr_auto_1fr] items-center text-sm font-semibold">
          <span className="text-side-blue">{blue.teamName}</span>
          <span />
          <span className="text-right text-side-red">{red.teamName}</span>
        </div>
        {STAT_LABELS.map(([key, label]) => {
          const b = blue.stats[key];
          const r = red.stats[key];
          const bn = typeof b === "number" ? b : 0;
          const rn = typeof r === "number" ? r : 0;
          const total = bn + rn;
          return (
            <div key={key} className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-1.5 text-sm">
              <div className="flex items-center justify-end gap-2">
                <span className="tabular">{val(b)}</span>
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                  <div className="ml-auto h-full rounded-full bg-side-blue" style={{ width: total ? `${(bn / total) * 100}%` : "0%" }} />
                </div>
              </div>
              <span className="w-24 text-center text-[11px] text-muted-foreground">{label}</span>
              <div className="flex items-center gap-2">
                <div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-side-red" style={{ width: total ? `${(rn / total) * 100}%` : "0%" }} />
                </div>
                <span className="tabular">{val(r)}</span>
              </div>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

function DraftStrip({ m }: { m: MatchDetail }) {
  if (m.draft.length === 0) {
    const bans = m.sides.map((s) => `${s.teamName}: ${s.bans.map(champ).join(", ") || "—"}`);
    return <p className="text-sm text-muted-foreground">Full draft order was not provided by the source. Bans: {bans.join(" · ")}</p>;
  }
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))" }}>
      {m.draft.map((d) => (
        <div
          key={d.sequence}
          className={cn(
            "rounded-md border px-2 py-1.5 text-xs",
            d.side === "BLUE" ? "border-side-blue/30 bg-side-blue/5" : "border-side-red/30 bg-side-red/5",
            d.action === "BAN" && "opacity-70",
          )}
        >
          <div className="flex justify-between text-[9px] uppercase tracking-wider text-muted-foreground">
            <span>{d.sequence}</span>
            <span>{d.action}</span>
          </div>
          <div className={cn("truncate font-medium", d.action === "BAN" && "line-through decoration-muted-foreground/60")}>{champ(d.champion)}</div>
        </div>
      ))}
    </div>
  );
}

function Scoreboard({ m, workspaceId }: { m: MatchDetail; workspaceId: string }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {m.sides.map((s) => (
        <Card key={s.side}>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className={s.side === "BLUE" ? "text-side-blue" : "text-side-red"}>{s.teamName}</CardTitle>
              <Badge variant={s.won ? "default" : "secondary"}>{s.won ? "Victory" : "Defeat"}</Badge>
            </div>
          </CardHeader>
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Player</TableHead>
                <TableHead>Champion</TableHead>
                <TableHead className="text-right">K/D/A</TableHead>
                <TableHead className="text-right">CS</TableHead>
                <TableHead className="text-right">Dmg</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {s.participants.map((p) => (
                <TableRow key={p.playerId}>
                  <TableCell>
                    <Link className="hover:text-primary" href={`/w/${workspaceId}/players/${p.playerId}`}>
                      {p.handle}
                    </Link>
                    <span className="ml-1.5 text-[10px] text-muted-foreground">{p.role}</span>
                  </TableCell>
                  <TableCell>{p.champion}</TableCell>
                  <TableCell className="text-right">
                    {p.kills}/{p.deaths}/{p.assists}
                  </TableCell>
                  <TableCell className="text-right text-muted-foreground">{p.cs ?? "—"}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{p.damageToChampions?.toLocaleString() ?? "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      ))}
    </div>
  );
}

export default function MatchPage() {
  const ws = useCurrentWorkspace();
  const { matchId } = useParams<{ matchId: string }>();
  const match = useMatch(ws.id, matchId);
  if (match.error) return <ErrorState error={match.error} onRetry={() => void match.refetch()} />;
  const m = match.data;
  const winner = m ? (m.winnerTeamId === m.blueTeam.id ? m.blueTeam.name : m.redTeam.name) : "";
  return (
    <div>
      <Link href={`/w/${ws.id}/matches`} className="mb-4 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-3.5" /> All matches
      </Link>
      <PageHeader
        eyebrow={
          <>
            {m ? `${m.tournament} · Patch ${m.patch}${m.seriesFormat ? ` · ${m.seriesFormat} game ${m.gameNumber ?? "?"}` : ""}` : "Match"} {m?.isDemo ? <DemoBadge /> : null}
          </>
        }
        title={
          m ? (
            <span>
              <span className="text-side-blue">{m.blueTeam.name}</span> <span className="text-muted-foreground">vs</span> <span className="text-side-red">{m.redTeam.name}</span>
            </span>
          ) : (
            "…"
          )
        }
        description={m ? `${winner} won in ${formatDuration(m.durationSeconds)} · ${formatDate(m.playedAt, true)}` : null}
      />
      {!m ? (
        <BlockSkeleton />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-5">
            <Card className="lg:col-span-3">
              <CardHeader>
                <CardTitle>Gold difference</CardTitle>
                <CardDescription>Blue minus red team gold, per minute.</CardDescription>
              </CardHeader>
              <CardContent>
                {m.goldTimeline.length ? (
                  <MatchGoldChart timeline={m.goldTimeline} blueName={m.blueTeam.name} redName={m.redTeam.name} />
                ) : (
                  <p className="py-16 text-center text-sm text-muted-foreground">The source did not include a gold timeline for this game.</p>
                )}
              </CardContent>
            </Card>
            <div className="lg:col-span-2">
              <SideStats m={m} />
            </div>
          </div>
          <SectionTitle>Event timeline</SectionTitle>
          <Card>
            <CardContent className="pt-5">
              {m.events.length ? <EventTimeline events={m.events} durationSeconds={m.durationSeconds} /> : <p className="text-sm text-muted-foreground">The source did not include objective or kill events for this game.</p>}
            </CardContent>
          </Card>
          <SectionTitle>Draft</SectionTitle>
          <Card>
            <CardContent className="pt-5">
              <DraftStrip m={m} />
            </CardContent>
          </Card>
          <SectionTitle>Scoreboard</SectionTitle>
          <Scoreboard m={m} workspaceId={ws.id} />
          <div className="mt-6 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Database className="size-3.5" /> Provenance: {m.provenance.sourceProvider} · external id <span className="font-mono">{m.provenance.sourceExternalId}</span> · file {m.provenance.fileName} · imported{" "}
            {formatDate(m.provenance.importedAt, true)}
          </div>
        </>
      )}
    </div>
  );
}
