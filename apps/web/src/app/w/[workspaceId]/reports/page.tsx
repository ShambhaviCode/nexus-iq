"use client";
import { FileText, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";
import { DemoBadge } from "@/components/badges";
import { PageHeader } from "@/components/page-header";
import { GenerateReportDialog } from "@/components/reports/generate-report-dialog";
import { ConfirmDialog } from "@/components/settings/confirm-dialog";
import { describeApiError } from "@/components/settings/errors";
import { EmptyState, QueryBoundary } from "@/components/states";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";
import { useDeleteReport, useReports } from "@/lib/hooks/reports";

export default function ReportsPage() {
  const ws = useCurrentWorkspace();
  const canWrite = useCan("COACH");
  const reports = useReports(ws.id);
  const remove = useDeleteReport(ws.id);
  const [pendingDelete, setPendingDelete] = useState<{ id: string; title: string } | null>(null);

  const confirmDelete = () => {
    if (!pendingDelete) return;
    remove.mutate(pendingDelete.id, {
      onSuccess: () => {
        toast.success("Report deleted");
        setPendingDelete(null);
      },
      onError: (e) => toast.error(describeApiError(e, "Could not delete the report.")),
    });
  };

  return (
    <>
      <PageHeader
        eyebrow="Reports"
        title="Scouting reports"
        description="Versioned, printable opponent reports built from deterministic analytics, with an optional evidence-grounded AI summary."
        actions={canWrite ? <GenerateReportDialog workspaceId={ws.id} /> : null}
      />
      <QueryBoundary query={reports} loading={<Skeleton className="h-64 rounded-xl" />}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-5" />}
              title="No reports yet"
              description={canWrite ? "Generate a report for any team with imported matches." : "Coaches and analysts can generate reports for this workspace."}
              action={canWrite ? <GenerateReportDialog workspaceId={ws.id} /> : undefined}
            />
          ) : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((r, i) => (
                <motion.li key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, delay: Math.min(i, 8) * 0.02 }}>
                  <div className="group flex h-full flex-col justify-between gap-4 rounded-xl border border-border bg-card/70 p-5 transition-colors hover:border-primary/40">
                    <div>
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        {r.containsDemoData ? <DemoBadge /> : null}
                        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{r.kind.toLowerCase()}</span>
                      </div>
                      <Link href={`/w/${ws.id}/reports/${r.id}`} className="font-medium leading-snug hover:text-primary focus-visible:text-primary outline-none">
                        {r.title}
                      </Link>
                      <div className="mt-1 text-xs text-muted-foreground">
                        {r.teamName ?? "Team removed"} · {formatDate(r.createdAt, true)}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button asChild size="sm" variant="secondary">
                        <Link href={`/w/${ws.id}/reports/${r.id}`}>Open</Link>
                      </Button>
                      {canWrite ? (
                        <Button size="sm" variant="ghost" aria-label={`Delete ${r.title}`} onClick={() => setPendingDelete({ id: r.id, title: r.title })}>
                          <Trash2 />
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </motion.li>
              ))}
            </ul>
          )
        }
      </QueryBoundary>
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title="Delete report?"
        description={`"${pendingDelete?.title ?? ""}" will be permanently removed for everyone in this workspace.`}
        confirmLabel="Delete"
        pending={remove.isPending}
        onConfirm={confirmDelete}
      />
    </>
  );
}
