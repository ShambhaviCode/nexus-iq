export function FormatsCard() {
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-border bg-card/60 p-4 text-xs leading-relaxed text-muted-foreground">
        <div className="mb-1.5 font-mono text-[11px] text-primary">nexus.match-dataset/v1 · JSON</div>
        Full fidelity. <code className="text-foreground">{"{ schemaVersion, dataset: { name, demo }, matches: [...] }"}</code>; each match has an{" "}
        <code className="text-foreground">externalId</code>, tournament, optional series (BO1/3/5 + game number), patch, timezone-qualified{" "}
        <code className="text-foreground">playedAt</code>, duration, exactly one BLUE and one RED team with 5 players and objective stats, and optionally
        the ordered 20-step draft, per-minute gold timeline and objective/kill events.
      </div>
      <div className="rounded-xl border border-border bg-card/60 p-4 text-xs leading-relaxed text-muted-foreground">
        <div className="mb-1.5 font-mono text-[11px] text-primary">nexus.match-rows/v1 · CSV</div>
        One row per player-game plus one <code className="text-foreground">role=TEAM</code> row per team-game, keyed by{" "}
        <code className="text-foreground">gameId</code>. Team rows carry objectives, first-objective flags, team gold at 10/15/20 and bans. CSV cannot
        express draft order, gold timelines or events, so metrics that need them report a missing-data reason instead of a value.
      </div>
    </div>
  );
}
