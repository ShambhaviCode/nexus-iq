"use client";
import { FEARLESS_MODES, type FearlessMode, SERIES_FORMATS, type SeriesFormat, type TeamKey } from "@nexus/draft-engine";
import type { TeamSummary } from "@nexus/shared";
import { Info, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export interface TeamChoice {
  name: string;
  /** Workspace team id when the name refers to a team in our data; null for a custom name. */
  teamId: string | null;
}

export interface SeriesSetupValue {
  a: TeamChoice;
  b: TeamChoice;
  format: SeriesFormat;
  fearless: FearlessMode;
  firstBlue: TeamKey;
}

const CUSTOM = "__custom";

const FEARLESS_HELP: Record<FearlessMode, string> = {
  OFF: "No cross-game restrictions: every champion is available in every game.",
  SOFT: "A champion a team picked earlier in the series is unavailable to that same team.",
  HARD: "A champion picked by either team earlier in the series is unavailable to both teams (current pro rule). Bans never lock champions.",
};

function TeamField({ id, label, value, teams, onChange }: { id: string; label: string; value: TeamChoice; teams: TeamSummary[]; onChange: (v: TeamChoice) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-select`}>{label}</Label>
      <Select
        value={value.teamId ?? CUSTOM}
        onValueChange={(v) => {
          if (v === CUSTOM) onChange({ name: value.teamId ? "" : value.name, teamId: null });
          else onChange({ name: teams.find((t) => t.id === v)?.name ?? "", teamId: v });
        }}
      >
        <SelectTrigger id={`${id}-select`} aria-label={`${label} source`}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={CUSTOM}>Custom name…</SelectItem>
          {teams.map((t) => (
            <SelectItem key={t.id} value={t.id}>
              {t.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {value.teamId === null ? (
        <Input id={`${id}-name`} aria-label={`${label} name`} placeholder="Team name" maxLength={80} value={value.name} onChange={(e) => onChange({ name: e.target.value, teamId: null })} />
      ) : null}
    </div>
  );
}

export function SeriesSetup({ value, teams, onChange, onStart, hasSeries }: { value: SeriesSetupValue; teams: TeamSummary[]; onChange: (v: SeriesSetupValue) => void; onStart: () => void; hasSeries: boolean }) {
  const valid = value.a.name.trim().length > 0 && value.b.name.trim().length > 0 && value.a.name.trim().toLowerCase() !== value.b.name.trim().toLowerCase();
  return (
    <Card>
      <CardHeader>
        <CardTitle>Series setup</CardTitle>
        <CardDescription>Rules are enforced by the Nexus draft engine — the same engine the API uses to validate saved scenarios.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <TeamField id="team-a" label="Team A (us)" value={value.a} teams={teams} onChange={(a) => onChange({ ...value, a })} />
        <TeamField id="team-b" label="Team B (opponent)" value={value.b} teams={teams} onChange={(b) => onChange({ ...value, b })} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="format">Format</Label>
          <Select value={value.format} onValueChange={(f) => onChange({ ...value, format: SERIES_FORMATS.find((x) => x === f) ?? value.format })}>
            <SelectTrigger id="format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SERIES_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  {f.replace("BO", "Best of ")}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Label htmlFor="fearless">Fearless</Label>
            <Tooltip>
              <TooltipTrigger aria-label="About Fearless modes" className="text-muted-foreground hover:text-foreground">
                <Info className="size-3.5" />
              </TooltipTrigger>
              <TooltipContent className="space-y-1">
                {FEARLESS_MODES.map((m) => (
                  <div key={m}>
                    <span className="font-semibold">{m}:</span> {FEARLESS_HELP[m]}
                  </div>
                ))}
              </TooltipContent>
            </Tooltip>
          </div>
          <Select value={value.fearless} onValueChange={(f) => onChange({ ...value, fearless: FEARLESS_MODES.find((x) => x === f) ?? value.fearless })}>
            <SelectTrigger id="fearless">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {FEARLESS_MODES.map((m) => (
                <SelectItem key={m} value={m}>
                  {m === "OFF" ? "Off" : m === "SOFT" ? "Soft (per team)" : "Hard (both teams)"}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="first-blue">Game 1 blue side</Label>
          <div className="flex gap-2">
            <Select value={value.firstBlue} onValueChange={(v) => onChange({ ...value, firstBlue: v === "b" ? "b" : "a" })}>
              <SelectTrigger id="first-blue">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="a">{value.a.name || "Team A"}</SelectItem>
                <SelectItem value="b">{value.b.name || "Team B"}</SelectItem>
              </SelectContent>
            </Select>
            <Button onClick={onStart} disabled={!valid} title={valid ? undefined : "Enter two different team names"}>
              <Play /> {hasSeries ? "New series" : "Start"}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
