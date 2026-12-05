"use client";
import { type SeriesState, type TeamKey, championName, lockedChampions } from "@nexus/draft-engine";
import { Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { teamName } from "./draft-helpers";

function TeamLocks({ series, team }: { series: SeriesState; team: TeamKey }) {
  const locks = lockedChampions(series, team);
  const all = [...locks.byTeam.map((id) => ({ id, own: true })), ...locks.byOpponent.map((id) => ({ id, own: false }))];
  return (
    <div>
      <div className="mb-1.5 text-xs font-medium">{teamName(series, team)} cannot pick</div>
      {all.length === 0 ? (
        <p className="text-xs text-muted-foreground">Nothing locked yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-1">
          {all.map(({ id, own }) => (
            <li key={id} className="rounded-md border border-warning/30 bg-warning/5 px-1.5 py-0.5 text-[11px]" title={own ? "Played by this team earlier in the series" : "Played by the opponent earlier in the series"}>
              {championName(id)}
              {own ? "" : " ·opp"}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function FearlessPanel({ series }: { series: SeriesState }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-4 text-warning" /> Fearless locks
        </CardTitle>
        <CardDescription>
          {series.config.fearless === "OFF"
            ? "Fearless is off for this series — no cross-game locks."
            : series.config.fearless === "HARD"
              ? "Hard Fearless: champions picked earlier in the series are locked for both teams."
              : "Soft Fearless: champions are locked only for the team that picked them."}
        </CardDescription>
      </CardHeader>
      {series.config.fearless === "OFF" ? null : (
        <CardContent className="flex flex-col gap-4">
          <TeamLocks series={series} team="a" />
          <TeamLocks series={series} team="b" />
        </CardContent>
      )}
    </Card>
  );
}
