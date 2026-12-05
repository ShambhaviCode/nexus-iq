"use client";
import { Loader2, RotateCcw } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { describeApiError } from "@/components/settings/errors";
import { QueryBoundary } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useCan } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";
import { useImportIssues, useImports, useRetryImport } from "@/lib/hooks/data";
import { ImportStatusBadge } from "./import-status";

const SEVERITY_VARIANT = { ERROR: "destructive", WARNING: "warning", INFO: "secondary" } as const;

function Issues({ workspaceId, importId }: { workspaceId: string; importId: string }) {
  const [page, setPage] = useState(1);
  const issues = useImportIssues(workspaceId, importId, page);
  return (
    <QueryBoundary query={issues} loading={<Skeleton className="h-40" />}>
      {(p) =>
        p.total === 0 ? (
          <p className="text-xs text-muted-foreground">No data-quality issues were recorded for this batch.</p>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="max-h-72 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border">
              {p.items.map((i) => (
                <li key={i.id} className="flex flex-col gap-1 px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={SEVERITY_VARIANT[i.severity]}>{i.severity}</Badge>
                    <span className="font-mono text-muted-foreground">{i.code}</span>
                    {i.matchExternalId ? <span className="font-mono text-muted-foreground">· {i.matchExternalId}</span> : null}
                  </div>
                  <div>{i.message}</div>
                  {i.path ? <div className="font-mono text-[11px] text-muted-foreground">{i.path}</div> : null}
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {p.total} issue{p.total === 1 ? "" : "s"} · page {p.page} of {Math.max(1, Math.ceil(p.total / p.pageSize))}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((x) => x - 1)}>
                  Previous
                </Button>
                <Button size="sm" variant="secondary" disabled={page * p.pageSize >= p.total} onClick={() => setPage((x) => x + 1)}>
                  Next
                </Button>
              </div>
            </div>
          </div>
        )
      }
    </QueryBoundary>
  );
}

export function ImportDetailDialog({ workspaceId, importId, onClose }: { workspaceId: string; importId: string | null; onClose: () => void }) {
  const imports = useImports(workspaceId);
  const retry = useRetryImport(workspaceId);
  const canRetry = useCan("ANALYST");
  const batch = imports.data?.items.find((b) => b.id === importId);
  return (
    <Dialog open={importId !== null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="truncate pr-6">{batch?.fileName ?? "Import"}</DialogTitle>
          <DialogDescription>Validation, deduplication and provenance for this batch.</DialogDescription>
        </DialogHeader>
        {!batch ? (
          <p className="text-sm text-muted-foreground">This import is not in the latest 50 batches.</p>
        ) : (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <ImportStatusBadge status={batch.status} />
              <span className="text-xs text-muted-foreground">
                {batch.provider} · attempt {batch.attempts} · queued {formatDate(batch.createdAt, true)}
                {batch.finishedAt ? ` · finished ${formatDate(batch.finishedAt, true)}` : ""}
              </span>
            </div>
            <dl className="grid grid-cols-4 gap-2 text-center">
              {(
                [
                  ["Created", batch.matchesCreated],
                  ["Updated", batch.matchesUpdated],
                  ["Skipped (unchanged)", batch.matchesSkipped],
                  ["Failed", batch.matchesFailed],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-lg border border-border bg-card/60 p-3">
                  <dd className="tabular text-xl font-semibold">{value}</dd>
                  <dt className="text-[11px] text-muted-foreground">{label}</dt>
                </div>
              ))}
            </dl>
            {batch.errorMessage ? <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">{batch.errorMessage}</p> : null}
            <div>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">Data-quality issues</h3>
              <Issues workspaceId={workspaceId} importId={batch.id} />
            </div>
            {batch.status === "FAILED" && canRetry ? (
              <div className="flex justify-end">
                <Button
                  onClick={() =>
                    retry.mutate(batch.id, {
                      onSuccess: () => toast.success("Import re-queued"),
                      onError: (e) => toast.error(describeApiError(e, "Could not retry the import.")),
                    })
                  }
                  disabled={retry.isPending}
                >
                  {retry.isPending ? <Loader2 className="animate-spin" /> : <RotateCcw />} Retry import
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
