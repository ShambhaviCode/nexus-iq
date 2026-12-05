"use client";
import {
  type GameState,
  MAX_GAMES,
  ROLES,
  type Role,
  type SeriesState,
  type Side,
  type TeamKey,
  championName,
  currentGame,
  currentStep,
  isGameComplete,
  seriesScore,
  teamOnSide,
} from "@nexus/draft-engine";
import { CheckCircle2, Play, Trophy, Undo2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { type DraftSlot, roleOf, slotsFor, teamName } from "./draft-helpers";

const NO_ROLE = "__none";

function BanSlot({ slot }: { slot: DraftSlot }) {
  return (
    <div
      aria-label={`Ban ${slot.step}: ${slot.championId ? championName(slot.championId) : slot.active ? "waiting" : "empty"}`}
      className={cn(
        "relative flex h-12 min-w-0 flex-1 items-center justify-center rounded-md border px-1 text-center text-[10px] leading-tight",
        slot.championId ? "border-border bg-muted/50 text-muted-foreground line-through" : "border-dashed border-border/70 text-muted-foreground/50",
        slot.active && "border-primary/70 text-primary no-underline",
      )}
    >
      {slot.active ? <span className="absolute inset-0 animate-pulse rounded-md bg-primary/10" aria-hidden /> : null}
      <span className="relative truncate">{slot.championId ? championName(slot.championId) : slot.active ? "Banning…" : `B${slot.step}`}</span>
    </div>
  );
}

function PickSlot({ slot, side, game, gameIndex, editable, onRole }: { slot: DraftSlot; side: Side; game: GameState | null; gameIndex: number; editable: boolean; onRole: (gameIndex: number, side: Side, championId: string, role: Role | null) => void }) {
  const reduce = useReducedMotion();
  const role = game && slot.championId ? roleOf(game, side, slot.championId) : undefined;
  return (
    <div
      className={cn(
        "relative flex h-12 items-center gap-2 overflow-hidden rounded-lg border px-3",
        slot.championId ? "border-border bg-card" : "border-dashed border-border/70",
        slot.active && "border-primary/70",
      )}
    >
      {slot.active ? <span className="absolute inset-0 animate-pulse bg-primary/10" aria-hidden /> : null}
      <span className="relative w-6 shrink-0 font-mono text-[10px] text-muted-foreground">{slot.step}</span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={slot.championId ?? (slot.active ? "active" : "empty")}
          initial={reduce ? false : { opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduce ? undefined : { opacity: 0, y: -4 }}
          transition={{ duration: 0.15 }}
          className={cn("relative min-w-0 flex-1 truncate text-sm", slot.championId ? "font-medium" : "text-muted-foreground/60", slot.active && "text-primary")}
        >
          {slot.championId ? championName(slot.championId) : slot.active ? "Picking…" : "—"}
        </motion.span>
      </AnimatePresence>
      {slot.championId && game ? (
        <Select
          value={role ?? NO_ROLE}
          disabled={!editable}
          onValueChange={(v) => {
            if (!slot.championId) return;
            onRole(gameIndex, side, slot.championId, ROLES.find((r) => r === v) ?? null);
          }}
        >
          <SelectTrigger className="relative h-7 w-28 text-xs" aria-label={`Role for ${championName(slot.championId)}`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={NO_ROLE}>No role</SelectItem>
            {ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {r.charAt(0) + r.slice(1).toLowerCase()}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ) : null}
    </div>
  );
}

function SideColumn({ series, game, gameIndex, side, isCurrent, onRole }: { series: SeriesState; game: GameState | null; gameIndex: number; side: Side; isCurrent: boolean; onRole: (gameIndex: number, side: Side, championId: string, role: Role | null) => void }) {
  const { bans, picks } = slotsFor(series, game, side, isCurrent);
  const team = game ? teamName(series, teamOnSide(game, side)) : side === "BLUE" ? "Blue side" : "Red side";
  return (
    <section aria-label={`${side === "BLUE" ? "Blue" : "Red"} side — ${team}`} className={cn("flex flex-col gap-3 rounded-xl border p-3", side === "BLUE" ? "border-side-blue/25 bg-side-blue/[0.03]" : "border-side-red/25 bg-side-red/[0.03]")}>
      <div className="flex items-center justify-between gap-2">
        <span className="truncate text-sm font-semibold">{team}</span>
        <Badge variant={side === "BLUE" ? "blue" : "red"}>{side === "BLUE" ? "Blue" : "Red"}</Badge>
      </div>
      <div>
        <div className="mb-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">Bans</div>
        <div className="flex gap-1.5">
          {bans.map((s) => (
            <BanSlot key={s.step} slot={s} />
          ))}
        </div>
      </div>
      <div>
        <div className="mb-1.5 text-[10px] uppercase tracking-widest text-muted-foreground">Picks</div>
        <div className="flex flex-col gap-1.5">
          {picks.map((s) => (
            <PickSlot key={s.step} slot={s} side={side} game={game} gameIndex={gameIndex} editable={game !== null} onRole={onRole} />
          ))}
        </div>
      </div>
    </section>
  );
}

export interface BoardActions {
  undo: () => void;
  complete: (winner: TeamKey) => void;
  nextGame: (blueTeam: TeamKey) => void;
  setRole: (gameIndex: number, side: Side, championId: string, role: Role | null) => void;
}

export function DraftBoard({ series, viewIndex, onViewIndex, actions }: { series: SeriesState; viewIndex: number; onViewIndex: (i: number) => void; actions: BoardActions }) {
  const live = currentGame(series);
  const step = currentStep(series);
  const score = seriesScore(series);
  const game = series.games[viewIndex] ?? null;
  const isCurrent = live !== null && game !== null && live.index === game.index;
  const complete = isGameComplete(series, live);
  const canStartNext = !live && !score.decided && series.games.length < MAX_GAMES[series.config.format];
  const lastBlue = series.games[series.games.length - 1]?.blueTeam ?? "a";
  const [nextBlue, setNextBlue] = useState<TeamKey>(lastBlue === "a" ? "b" : "a");
  const total = series.config.sequence.length;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card/70 p-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-sm">
            <Trophy className="size-4 text-primary" />
            <span className="font-medium">{teamName(series, "a")}</span>
            <span className="tabular rounded-md bg-elevated px-2 py-0.5 font-mono text-sm" aria-label={`Series score ${score.a} to ${score.b}`}>
              {score.a} – {score.b}
            </span>
            <span className="font-medium">{teamName(series, "b")}</span>
          </div>
          <Badge variant="secondary">
            {series.config.format} · Fearless {series.config.fearless}
          </Badge>
          {score.decided && score.winner ? <Badge>{teamName(series, score.winner)} won the series</Badge> : null}
        </div>
        <div role="status" aria-live="polite" className="font-mono text-xs uppercase tracking-wider text-muted-foreground">
          {step ? (
            <>
              Step {step.step}/{total} ·{" "}
              <span className={step.side === "BLUE" ? "text-side-blue" : "text-side-red"}>
                {step.side} {step.action}
              </span>
            </>
          ) : complete ? (
            "Draft complete — record the winner"
          ) : live ? (
            ""
          ) : score.decided ? (
            "Series decided"
          ) : (
            "Between games"
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Games" className="flex gap-1">
          {series.games.map((g) => (
            <button
              key={g.index}
              role="tab"
              aria-selected={viewIndex === g.index}
              onClick={() => onViewIndex(g.index)}
              className={cn(
                "h-8 rounded-md border px-3 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring",
                viewIndex === g.index ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              Game {g.index + 1}
              {g.winner ? ` · ${teamName(series, g.winner)}` : live?.index === g.index ? " · live" : ""}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {live ? (
            <Button size="sm" variant="secondary" onClick={actions.undo} disabled={live.actions.length === 0} title="Undo (Ctrl/Cmd+Z)">
              <Undo2 /> Undo
            </Button>
          ) : null}
          {complete && live ? (
            <>
              <span className="text-xs text-muted-foreground">Winner:</span>
              {(["a", "b"] as const).map((t) => (
                <Button key={t} size="sm" onClick={() => actions.complete(t)}>
                  <CheckCircle2 /> {teamName(series, t)}
                </Button>
              ))}
            </>
          ) : null}
          {canStartNext ? (
            <>
              <Select value={nextBlue} onValueChange={(v) => setNextBlue(v === "b" ? "b" : "a")}>
                <SelectTrigger className="h-8 w-48 text-xs" aria-label="Blue side for next game">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="a">{teamName(series, "a")} on blue</SelectItem>
                  <SelectItem value="b">{teamName(series, "b")} on blue</SelectItem>
                </SelectContent>
              </Select>
              <Button size="sm" onClick={() => actions.nextGame(nextBlue)}>
                <Play /> Start game {series.games.length + 1}
              </Button>
            </>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <SideColumn series={series} game={game} gameIndex={viewIndex} side="BLUE" isCurrent={isCurrent} onRole={actions.setRole} />
        <SideColumn series={series} game={game} gameIndex={viewIndex} side="RED" isCurrent={isCurrent} onRole={actions.setRole} />
      </div>
    </div>
  );
}
