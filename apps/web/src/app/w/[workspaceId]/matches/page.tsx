"use client";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { MatchRow } from "@/components/match-row";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { useMatches, useOverview, useTeams } from "@/lib/hooks/queries";

const PAGE_SIZE = 20;

function MatchesView() {
  const ws = useCurrentWorkspace();
  const router = useRouter();
  const params = useSearchParams();
  const teamId = params.get("teamId") ?? undefined;
  const patch = params.get("patch") ?? undefined;
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  const teams = useTeams(ws.id);
  const overview = useOverview(ws.id);
  const matches = useMatches(ws.id, { teamId, patch, page, pageSize: PAGE_SIZE });

  const setParam = (key: string, value: string | undefined) => {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    router.replace(`/w/${ws.id}/matches${next.toString() ? `?${next.toString()}` : ""}`);
  };
  const totalPages = matches.data ? Math.max(1, Math.ceil(matches.data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <PageHeader eyebrow="Match history" title="Matches" description="Every imported game with provenance. Filter by team or patch; open a game for its draft, gold timeline and events." />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select value={teamId ?? "all"} onValueChange={(v) => setParam("teamId", v === "all" ? undefined : v)}>
          <SelectTrigger className="w-56" aria-label="Filter by team">
            <SelectValue placeholder="All teams" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All teams</SelectItem>
            {(teams.data ?? []).map((t) => (
              <SelectItem key={t.id} value={t.id}>
                {t.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={patch ?? "all"} onValueChange={(v) => setParam("patch", v === "all" ? undefined : v)}>
          <SelectTrigger className="w-40" aria-label="Filter by patch">
            <SelectValue placeholder="All patches" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All patches</SelectItem>
            {(overview.data?.coverage.patches ?? []).map((p) => (
              <SelectItem key={p.patch} value={p.patch}>
                Patch {p.patch}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {matches.data ? <span className="tabular text-xs text-muted-foreground">{matches.data.total} games</span> : null}
      </div>
      {matches.error ? (
        <ErrorState error={matches.error} onRetry={() => void matches.refetch()} />
      ) : !matches.data ? (
        <Skeleton className="h-[480px] rounded-xl" />
      ) : matches.data.items.length === 0 ? (
        <EmptyState
          icon={<Trophy className="size-5" />}
          title="No matches"
          description={
            teamId || patch ? (
              "No games match these filters."
            ) : (
              <>
                Import data to see matches.{" "}
                <Link className="text-primary hover:underline" href={`/w/${ws.id}/data`}>
                  Go to data
                </Link>
              </>
            )
          }
        />
      ) : (
        <>
          <Card>
            <CardContent className="p-2">
              {matches.data.items.map((m) => (
                <MatchRow key={m.id} m={m} workspaceId={ws.id} perspectiveTeamId={teamId} />
              ))}
            </CardContent>
          </Card>
          <div className="mt-4 flex items-center justify-between">
            <span className="tabular text-xs text-muted-foreground">
              Page {page} of {totalPages}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setParam("page", String(page - 1))}>
                <ChevronLeft /> Previous
              </Button>
              <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => setParam("page", String(page + 1))}>
                Next <ChevronRight />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function MatchesPage() {
  return (
    <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}>
      <MatchesView />
    </Suspense>
  );
}
