"use client";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
import { EmptyState, QueryBoundary } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCan, useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";
import { useAuditLogs, useMembers } from "@/lib/hooks/settings";
import { humanizeAction } from "./errors";

export function AuditPanel() {
  const ws = useCurrentWorkspace();
  const isAdmin = useCan("ADMIN");
  const [page, setPage] = useState(1);
  const logs = useAuditLogs(ws.id, page, isAdmin);
  const members = useMembers(ws.id);
  if (!isAdmin) {
    return <p className="rounded-xl border border-dashed border-border p-4 text-xs text-muted-foreground">The audit log is visible to workspace admins and owners.</p>;
  }
  const nameOf = (userId: string | null) => (userId ? (members.data?.items.find((m) => m.userId === userId)?.displayName ?? `${userId.slice(0, 8)}…`) : "System");
  return (
    <QueryBoundary query={logs} loading={<Skeleton className="h-48 rounded-xl" />}>
      {(p) =>
        p.total === 0 ? (
          <EmptyState icon={<ShieldCheck className="size-5" />} title="No audit events" description="Sign-ins, membership changes, imports, drafts and reports will appear here." />
        ) : (
          <div className="flex flex-col gap-2">
            <div className="rounded-xl border border-border bg-card/60">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>When</TableHead>
                    <TableHead>Action</TableHead>
                    <TableHead>Actor</TableHead>
                    <TableHead>Entity</TableHead>
                    <TableHead>Request</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.items.map((a) => {
                    const { area, label } = humanizeAction(a.action);
                    return (
                      <TableRow key={a.id}>
                        <TableCell className="text-muted-foreground">{formatDate(a.createdAt, true)}</TableCell>
                        <TableCell>
                          <Badge variant="outline" className="mr-2 uppercase">
                            {area}
                          </Badge>
                          {label}
                        </TableCell>
                        <TableCell>{nameOf(a.actorUserId)}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {a.entityType}
                          {a.entityId ? <span className="font-mono"> · {a.entityId.slice(0, 8)}…</span> : null}
                        </TableCell>
                        <TableCell className="font-mono text-[11px] text-muted-foreground">{a.requestId ? `${a.requestId.slice(0, 8)}…` : "—"}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>
                {p.total} event{p.total === 1 ? "" : "s"} · page {p.page} of {Math.max(1, Math.ceil(p.total / p.pageSize))}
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
