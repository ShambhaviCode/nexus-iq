"use client";
import { Database } from "lucide-react";
import { EmptyState, QueryBoundary } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format";
import { useImports } from "@/lib/hooks/data";
import { DemoBadge } from "@/components/badges";
import { formatBytes } from "./file-validation";
import { ImportStatusBadge } from "./import-status";

export function ImportsTable({ workspaceId, onOpen }: { workspaceId: string; onOpen: (id: string) => void }) {
  const imports = useImports(workspaceId);
  return (
    <QueryBoundary query={imports} loading={<Skeleton className="h-48 rounded-xl" />}>
      {(page) =>
        page.items.length === 0 ? (
          <EmptyState icon={<Database className="size-5" />} title="No imports yet" description="Upload a match file or load the demo dataset to start analysing opponents." />
        ) : (
          <div className="rounded-xl border border-border bg-card/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>File</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Created</TableHead>
                  <TableHead className="text-right">Updated</TableHead>
                  <TableHead className="text-right">Skipped</TableHead>
                  <TableHead className="text-right">Failed</TableHead>
                  <TableHead className="text-right">Issues</TableHead>
                  <TableHead className="text-right">Imported</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((b) => (
                  <TableRow key={b.id} className="cursor-pointer" onClick={() => onOpen(b.id)}>
                    <TableCell>
                      <button type="button" onClick={() => onOpen(b.id)} className="text-left outline-none hover:text-primary focus-visible:text-primary">
                        <span className="block max-w-64 truncate font-medium">{b.fileName}</span>
                        <span className="text-[11px] text-muted-foreground">
                          {b.provider} · {b.format.toUpperCase()} · {formatBytes(b.sizeBytes)}
                        </span>
                      </button>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        <ImportStatusBadge status={b.status} />
                        {b.isDemo ? <DemoBadge /> : null}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">{b.matchesCreated}</TableCell>
                    <TableCell className="text-right">{b.matchesUpdated}</TableCell>
                    <TableCell className="text-right text-muted-foreground">{b.matchesSkipped}</TableCell>
                    <TableCell className={b.matchesFailed ? "text-right text-destructive" : "text-right text-muted-foreground"}>{b.matchesFailed}</TableCell>
                    <TableCell className="text-right">
                      {b.issueCounts.errors ? <span className="text-destructive">{b.issueCounts.errors}E </span> : null}
                      {b.issueCounts.warnings ? <span className="text-warning">{b.issueCounts.warnings}W </span> : null}
                      {b.issueCounts.info ? <span className="text-muted-foreground">{b.issueCounts.info}i</span> : null}
                      {!b.issueCounts.errors && !b.issueCounts.warnings && !b.issueCounts.info ? <span className="text-muted-foreground">—</span> : null}
                    </TableCell>
                    <TableCell className="text-right text-muted-foreground">{formatDate(b.createdAt, true)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )
      }
    </QueryBoundary>
  );
}
