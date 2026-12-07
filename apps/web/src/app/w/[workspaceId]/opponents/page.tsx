"use client";
import { Search, Target } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DemoBadge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { EmptyState, QueryBoundary } from "@/components/states";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate, initials, pct } from "@/lib/format";
import { useTeams } from "@/lib/hooks/queries";
import { patchSummary } from "@/lib/patch";

type SortKey = "name" | "games" | "winrate" | "last";

export default function OpponentsPage() {
  const ws = useCurrentWorkspace();
  const teams = useTeams(ws.id);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("winrate");

  const rows = useMemo(() => {
    const list = (teams.data ?? []).filter((t) => t.name.toLowerCase().includes(q.toLowerCase()) || (t.shortName ?? "").toLowerCase().includes(q.toLowerCase()));
    const wr = (t: { wins: number; games: number }) => (t.games ? t.wins / t.games : -1);
    return [...list].sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name) : sort === "games" ? b.games - a.games : sort === "last" ? (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "") : wr(b) - wr(a),
    );
  }, [teams.data, q, sort]);

  const header = (key: SortKey, label: string, className?: string) => (
    <TableHead className={className}>
      <button type="button" onClick={() => setSort(key)} className={sort === key ? "text-primary" : "hover:text-foreground"} aria-pressed={sort === key}>
        {label}
      </button>
    </TableHead>
  );

  return (
    <div>
      <PageHeader eyebrow="Opponent intelligence" title="Teams" description="Every team in your imported data. Open a team for its scouting profile, players, draft tendencies and match history." />
      <div className="mb-4 flex items-center gap-3">
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search teams" className="pl-8" aria-label="Search teams" />
        </div>
      </div>
      <QueryBoundary query={teams} loading={<Skeleton className="h-96 rounded-xl" />}>
        {(all) =>
          all.length === 0 ? (
            <EmptyState
              icon={<Target className="size-5" />}
              title="No teams yet"
              description={
                <>
                  Teams appear after you import match data.{" "}
                  <Link className="text-primary hover:underline" href={`/w/${ws.id}/data`}>
                    Import data
                  </Link>
                </>
              }
            />
          ) : rows.length === 0 ? (
            <EmptyState title="No matching teams" description={`Nothing matches “${q}”.`} />
          ) : (
            <Card>
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {header("name", "Team")}
                    {header("games", "Games", "text-right")}
                    <TableHead className="text-right">Record</TableHead>
                    {header("winrate", "Win rate", "text-right")}
                    <TableHead>Patches</TableHead>
                    {header("last", "Last played", "text-right")}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((t) => {
                    const wr = t.games ? t.wins / t.games : 0;
                    return (
                      <TableRow key={t.id}>
                        <TableCell>
                          <Link href={`/w/${ws.id}/opponents/${t.id}`} className="flex items-center gap-3 font-medium hover:text-primary">
                            <span className="flex size-8 items-center justify-center rounded-md border border-border bg-elevated text-[10px] font-bold text-muted-foreground">{t.shortName ?? initials(t.name)}</span>
                            {t.name}
                            {t.isDemo ? <DemoBadge /> : null}
                          </Link>
                        </TableCell>
                        <TableCell className="text-right">{t.games}</TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {t.wins}–{t.losses}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-muted" aria-hidden>
                              <div className="h-full rounded-full bg-primary" style={{ width: `${wr * 100}%` }} />
                            </div>
                            <span className="w-10 font-medium">{pct(t.wins, t.games)}</span>
                          </div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs text-muted-foreground" title={t.patches.join(", ")}>
                          {patchSummary(t.patches)}
                        </TableCell>
                        <TableCell className="text-right text-xs text-muted-foreground">{formatDate(t.lastPlayedAt)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Card>
          )
        }
      </QueryBoundary>
    </div>
  );
}
