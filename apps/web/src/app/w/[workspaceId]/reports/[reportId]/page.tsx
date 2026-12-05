"use client";
import { ArrowLeft, Printer, Trash2 } from "lucide-react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/badges";
import { AiSummary } from "@/components/reports/ai-summary";
import { windowLabel } from "@/components/reports/report-data";
import { ReportSection } from "@/components/reports/report-sections";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import { describeApiError } from "@/components/settings/errors";
import { QueryBoundary } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";
import { useDeleteReport, useReport } from "@/lib/hooks/reports";

export default function ReportDetailPage() {
  const ws = useCurrentWorkspace();
  const { reportId } = useParams<{ reportId: string }>();
  const router = useRouter();
  const canWrite = useCan("COACH");
  const report = useReport(ws.id, reportId);
  const remove = useDeleteReport(ws.id);
  const [confirming, setConfirming] = useState(false);

  const onDelete = () =>
    remove.mutate(reportId, {
      onSuccess: () => {
        toast.success("Report deleted");
        router.replace(`/w/${ws.id}/reports`);
      },
      onError: (e) => toast.error(describeApiError(e, "Could not delete the report.")),
    });

  return (
    <QueryBoundary
      query={report}
      loading={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-10 w-96" />
          <Skeleton className="h-[480px] rounded-xl" />
        </div>
      }
    >
      {(r) => {
        const c = r.content;
        return (
          <article className="mx-auto max-w-5xl">
            <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-2">
              <Button asChild variant="ghost" size="sm">
                <Link href={`/w/${ws.id}/reports`}>
                  <ArrowLeft /> All reports
                </Link>
              </Button>
              <div className="flex gap-2">
                <Button variant="secondary" size="sm" onClick={() => window.print()}>
                  <Printer /> Print / Save as PDF
                </Button>
                {canWrite ? (
                  <Button variant="ghost" size="sm" onClick={() => setConfirming(true)} aria-label="Delete report">
                    <Trash2 /> Delete
                  </Button>
                ) : null}
              </div>
            </div>

            <header className="rounded-xl border border-border bg-card/70 p-6">
              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] uppercase tracking-[0.14em] text-muted-foreground">
                Scouting report {c.containsDemoData ? <DemoBadge /> : null}
              </div>
              <h1 className="text-balance text-2xl font-semibold tracking-tight md:text-3xl">{r.title}</h1>
              <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-muted-foreground">Team</dt>
                  <dd className="font-medium">
                    {r.teamId ? (
                      <Link className="hover:text-primary" href={`/w/${ws.id}/opponents/${r.teamId}`}>
                        {c.team.name}
                      </Link>
                    ) : (
                      c.team.name
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Window</dt>
                  <dd className="tabular">
                    {windowLabel(c.window)}
                    {c.window.from || c.window.to ? (
                      <span className="block text-xs text-muted-foreground">
                        {formatDate(c.window.from)} – {formatDate(c.window.to)}
                      </span>
                    ) : null}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Generated</dt>
                  <dd className="tabular">{formatDate(c.generatedAt, true)}</dd>
                </div>
              </dl>
            </header>

            <div className="mt-6">
              <AiSummary status={c.aiStatus} answer={c.aiSummary} />
            </div>

            {c.sections.map((s) => (
              <ReportSection key={s.id} section={s} workspaceId={ws.id} teamName={c.team.name} />
            ))}

            <footer className="mt-10 border-t border-border pt-4 text-xs text-muted-foreground">
              Based on {c.sourceMatchIds.length} source match{c.sourceMatchIds.length === 1 ? "" : "es"}. Every figure in this report is computed by
              Nexus IQ&apos;s deterministic analytics and shown with its sample size; the AI summary, when present, may only cite that evidence.
              {c.containsDemoData ? " This report includes synthetic demo data and does not describe real teams." : ""}
            </footer>

            <ConfirmDialog
              open={confirming}
              onOpenChange={setConfirming}
              title="Delete report?"
              description="This report will be permanently removed for everyone in this workspace."
              confirmLabel="Delete"
              pending={remove.isPending}
              onConfirm={onDelete}
            />
          </article>
        );
      }}
    </QueryBoundary>
  );
}
