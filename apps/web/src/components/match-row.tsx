import type { MatchListItem } from "@nexus/shared";
import Link from "next/link";
import { formatDate, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Compact match line: blue vs red, winner highlighted, with duration/patch. */
export function MatchRow({ m, workspaceId, perspectiveTeamId }: { m: MatchListItem; workspaceId: string; perspectiveTeamId?: string }) {
  const blueWon = m.winnerTeamId === m.blueTeam.id;
  const perspectiveWon = perspectiveTeamId ? m.winnerTeamId === perspectiveTeamId : undefined;
  return (
    <Link
      href={`/w/${workspaceId}/matches/${m.id}`}
      className="group grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-accent/50"
    >
      <span
        className={cn(
          "h-8 w-1 rounded-full",
          perspectiveWon === undefined ? "bg-border" : perspectiveWon ? "bg-primary" : "bg-side-red/70",
        )}
        aria-label={perspectiveWon === undefined ? undefined : perspectiveWon ? "Win" : "Loss"}
      />
      <div className="min-w-0">
        <div className="flex items-center gap-2 text-sm">
          <span className={cn("truncate", blueWon ? "font-semibold" : "text-muted-foreground")}>
            <span className="mr-1.5 text-[10px] font-semibold text-side-blue">BLUE</span>
            {m.blueTeam.name}
          </span>
          <span className="text-muted-foreground/60">vs</span>
          <span className={cn("truncate", !blueWon ? "font-semibold" : "text-muted-foreground")}>
            {m.redTeam.name}
            <span className="ml-1.5 text-[10px] font-semibold text-side-red">RED</span>
          </span>
        </div>
        <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {m.tournament} · Patch {m.patch}
          {m.seriesFormat ? ` · ${m.seriesFormat} G${m.gameNumber ?? "?"}` : ""}
        </div>
      </div>
      <div className="text-right text-[11px] text-muted-foreground tabular">
        <div>{formatDuration(m.durationSeconds)}</div>
        <div>{formatDate(m.playedAt)}</div>
      </div>
    </Link>
  );
}
