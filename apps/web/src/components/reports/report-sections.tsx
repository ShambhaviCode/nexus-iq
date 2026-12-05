"use client";
import type { MetricResult, ReportContent } from "@nexus/shared";
import Link from "next/link";
import type { ReactNode } from "react";
import { ResultBadge, SideBadge } from "@/components/badges";
import { MetricTable } from "@/components/metric";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { champ, formatDate, formatDuration, formatMetric } from "@/lib/format";
import { GoldCurveChart } from "./gold-curve-chart";
import { draftSectionDataSchema, macroSectionDataSchema, matchesSectionDataSchema, parseSectionData, playersSectionDataSchema } from "./report-data";

type Section = ReportContent["sections"][number];

function SectionShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page" aria-label={title}>
      <h2 className="mb-3 mt-8 border-b border-border pb-2 text-base font-semibold tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function Unavailable() {
  return <p className="text-xs text-warning">This section&apos;s data could not be read (report format mismatch). Regenerate the report.</p>;
}

/** Key player metrics, chosen by id suffix so new metrics do not break the layout. */
const PLAYER_KEYS = ["kda", "cs_per_min", "kill_participation", "damage_share", "gold_share", "vision_per_min"];
function keyPlayerMetrics(metrics: MetricResult[]): MetricResult[] {
  return PLAYER_KEYS.flatMap((k) => metrics.filter((m) => m.metricId.endsWith(k))).slice(0, 4);
}

function ChampionList({ title, items }: { title: string; items: { champion: string; count: number }[] }) {
  return (
    <div>
      <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h3>
      {items.length === 0 ? (
        <p className="text-xs text-muted-foreground">No data in this window.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {items.slice(0, 8).map((c) => (
            <li key={c.champion} className="flex justify-between gap-2">
              <span>{champ(c.champion)}</span>
              <span className="tabular text-muted-foreground">{c.count}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ReportSection({ section, workspaceId, teamName }: { section: Section; workspaceId: string; teamName: string }) {
  switch (section.kind) {
    case "metrics":
      return (
        <SectionShell title={section.title}>
          {section.metrics.length ? <MetricTable metrics={section.metrics} /> : <p className="text-xs text-muted-foreground">No metrics in this section.</p>}
        </SectionShell>
      );
    case "macro": {
      const data = parseSectionData(macroSectionDataSchema, section.data);
      return (
        <SectionShell title={section.title}>
          {section.body ? <p className="mb-4 whitespace-pre-line text-sm text-muted-foreground">{section.body}</p> : null}
          {!data ? (
            <Unavailable />
          ) : (
            <div className="flex flex-col gap-5">
              {data.goldDiffCurve.length ? (
                <div className="rounded-xl border border-border/80 bg-card/60 p-4">
                  <div className="mb-1 text-xs text-muted-foreground">Mean gold difference by minute (95% CI)</div>
                  <GoldCurveChart curve={data.goldDiffCurve} teamName={teamName} />
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No gold timelines in this window.</p>
              )}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>First objective</TableHead>
                    <TableHead className="text-right">Median</TableHead>
                    <TableHead className="text-right">P25 – P75</TableHead>
                    <TableHead className="text-right">Control rate</TableHead>
                    <TableHead className="text-right">n</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.objectiveTimings.map((o) => (
                    <TableRow key={o.type}>
                      <TableCell className="capitalize">{o.type.toLowerCase().replace(/_/g, " ")}</TableCell>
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
              {section.metrics.length ? <MetricTable metrics={section.metrics} /> : null}
            </div>
          )}
        </SectionShell>
      );
    }
    case "players": {
      const players = parseSectionData(playersSectionDataSchema, section.data);
      return (
        <SectionShell title={section.title}>
          {!players ? (
            <Unavailable />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Player</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead className="text-right">Games</TableHead>
                  <TableHead>Key metrics</TableHead>
                  <TableHead>Top champions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {players.map((p) => (
                  <TableRow key={`${p.handle}-${p.role}`}>
                    <TableCell className="font-medium">
                      {p.playerId ? (
                        <Link className="hover:text-primary" href={`/w/${workspaceId}/players/${p.playerId}`}>
                          {p.handle}
                        </Link>
                      ) : (
                        p.handle
                      )}
                    </TableCell>
                    <TableCell className="text-muted-foreground">{p.role}</TableCell>
                    <TableCell className="text-right">{p.games}</TableCell>
                    <TableCell className="whitespace-normal text-xs">
                      {keyPlayerMetrics(p.metrics).map((m) => (
                        <span key={m.metricId} className="mr-3 inline-block">
                          <span className="text-muted-foreground">{m.label}</span> <span className="tabular font-medium">{formatMetric(m.value, m.unit)}</span>
                        </span>
                      ))}
                    </TableCell>
                    <TableCell className="whitespace-normal text-xs">
                      {p.championPool
                        .slice(0, 3)
                        .map((c) => `${champ(c.champion)} ${c.wins}-${c.games - c.wins}`)
                        .join(" · ") || "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionShell>
      );
    }
    case "draft": {
      const d = parseSectionData(draftSectionDataSchema, section.data);
      return (
        <SectionShell title={section.title}>
          {!d ? (
            <Unavailable />
          ) : (
            <div className="grid gap-6 lg:grid-cols-[2fr_1fr_1fr]">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Champion</TableHead>
                    <TableHead className="text-right">Picks</TableHead>
                    <TableHead className="text-right">Win rate</TableHead>
                    <TableHead className="text-right">Bans by</TableHead>
                    <TableHead className="text-right">Banned vs</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.champions.slice(0, 15).map((c) => (
                    <TableRow key={c.champion}>
                      <TableCell>
                        {champ(c.champion)} <span className="text-xs text-muted-foreground">{c.roles.join("/")}</span>
                      </TableCell>
                      <TableCell className="text-right">{c.picks}</TableCell>
                      <TableCell className="text-right">{c.picks ? formatMetric(c.wins / c.picks, "ratio") : "—"}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{c.bansBy}</TableCell>
                      <TableCell className="text-right text-muted-foreground">{c.bansAgainst}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <ChampionList title="First-pick priority" items={d.firstPickPriority} />
              <ChampionList title="Banned against them" items={d.bansAgainst} />
            </div>
          )}
        </SectionShell>
      );
    }
    case "matches": {
      const matches = parseSectionData(matchesSectionDataSchema, section.data);
      return (
        <SectionShell title={section.title}>
          {!matches ? (
            <Unavailable />
          ) : matches.length === 0 ? (
            <p className="text-xs text-muted-foreground">No matches in this window.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Opponent</TableHead>
                  <TableHead>Side</TableHead>
                  <TableHead>Result</TableHead>
                  <TableHead className="text-right">Duration</TableHead>
                  <TableHead className="text-right">GD@15</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matches.map((m) => (
                  <TableRow key={m.matchId}>
                    <TableCell>
                      <Link className="hover:text-primary" href={`/w/${workspaceId}/matches/${m.matchId}`}>
                        {formatDate(m.playedAt)}
                      </Link>
                    </TableCell>
                    <TableCell>{m.opponent}</TableCell>
                    <TableCell>
                      <SideBadge side={m.side} />
                    </TableCell>
                    <TableCell>
                      <ResultBadge won={m.won} />
                    </TableCell>
                    <TableCell className="text-right">{formatDuration(m.durationSeconds)}</TableCell>
                    <TableCell className="text-right">{formatMetric(m.goldDiffAt15 ?? null, "gold")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </SectionShell>
      );
    }
    case "narrative":
      return <SectionShell title={section.title}>{section.body ? <p className="whitespace-pre-line text-sm">{section.body}</p> : <Unavailable />}</SectionShell>;
  }
}
