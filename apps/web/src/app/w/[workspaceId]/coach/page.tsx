"use client";
import type { IntelligenceQueryDto } from "@nexus/shared";
import { Bot, KeyRound } from "lucide-react";
import { useState } from "react";
import { CoachAnswer } from "@/components/coach/coach-answer";
import { CoachComposer } from "@/components/coach/coach-composer";
import { failureMessage } from "@/components/coach/coach-helpers";
import { CoachHistory } from "@/components/coach/coach-history";
import { CoachProgress } from "@/components/coach/coach-progress";
import { PageHeader } from "@/components/page-header";
import { EmptyState, ErrorState } from "@/components/states";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { useAiQueries, useAiStatus, useAskCoach } from "@/lib/hooks/coach";
import { useDraftScenarios } from "@/lib/hooks/draft";
import { useTeams } from "@/lib/hooks/queries";

export default function CoachPage() {
  const ws = useCurrentWorkspace();
  const canAsk = useCan("COACH");
  const status = useAiStatus(ws.id);
  const history = useAiQueries(ws.id);
  const teams = useTeams(ws.id);
  const scenarios = useDraftScenarios(ws.id);
  const ask = useAskCoach(ws.id);
  const [selected, setSelected] = useState<IntelligenceQueryDto | null>(null);

  const shown = ask.isPending ? null : selected;

  let main;
  if (status.error) {
    main = <ErrorState error={status.error} onRetry={() => void status.refetch()} />;
  } else if (!status.data) {
    main = <Skeleton className="h-56 rounded-xl" />;
  } else if (!status.data.available) {
    main = (
      <Card className="border-warning/30">
        <CardContent className="flex flex-col gap-3 pt-5">
          <div className="flex items-center gap-2 text-sm font-medium">
            <KeyRound className="size-4 text-warning" /> AI coach unavailable on this server
          </div>
          <p className="text-sm text-muted-foreground">{status.data.reason}</p>
          <p className="text-xs text-muted-foreground">
            An administrator must set <span className="font-mono text-foreground/80">ANTHROPIC_API_KEY</span> (and optionally <span className="font-mono text-foreground/80">ANTHROPIC_MODEL</span>) on the API and restart it. Nexus IQ never shows generated answers without a configured, evidence-grounded provider. All deterministic analytics remain available.
          </p>
        </CardContent>
      </Card>
    );
  } else if (!canAsk) {
    main = <EmptyState icon={<Bot className="size-5" />} title="Coach role required" description="Asking the AI coach requires the Coach role or higher. You can still read previous answers from the history." />;
  } else {
    main = (
      <Card>
        <CardContent className="pt-5">
          <CoachComposer
            teams={teams.data ?? []}
            scenarios={scenarios.data ?? []}
            pending={ask.isPending}
            onSubmit={(body) => {
              setSelected(null);
              ask.mutate(body, { onSuccess: (q) => setSelected(q) });
            }}
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <PageHeader
        eyebrow={
          <>
            <Bot className="size-3.5" /> AI coach
          </>
        }
        title="Evidence-grounded AI coach"
        description={
          status.data?.available
            ? `Claude (${status.data.model ?? "configured model"}) answers using only deterministic tools over your match data. Every claim cites evidence; confidence comes from sample size and coverage.`
            : "Answers are built only from deterministic tools over your match data, with every claim citing evidence."
        }
      />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-6">
          {main}
          {ask.isPending ? <CoachProgress /> : null}
          {ask.error && !ask.isPending ? (
            <div role="alert" className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
              {failureMessage(ask.error)}
            </div>
          ) : null}
          {shown ? <CoachAnswer key={shown.id} query={shown} workspaceId={ws.id} /> : null}
          {!shown && !ask.isPending && status.data?.available && canAsk ? (
            <EmptyState icon={<Bot className="size-5" />} title="Ask your first question" description="Pick a focus team or opponent for sharper answers, or use one of the suggestions above." />
          ) : null}
        </div>
        <CoachHistory query={history} selectedId={selected?.id ?? null} onSelect={setSelected} />
      </div>
    </>
  );
}
