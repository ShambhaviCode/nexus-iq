"use client";
import type { IntelligenceQueryDto } from "@nexus/shared";
import { History } from "lucide-react";
import { ConfidenceChip } from "@/components/metric";
import { ErrorState } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

export function CoachHistory({ query, selectedId, onSelect }: { query: { data: { items: IntelligenceQueryDto[] } | undefined; error: unknown; refetch: () => unknown }; selectedId: string | null; onSelect: (q: IntelligenceQueryDto) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <History className="size-4 text-muted-foreground" /> History
        </CardTitle>
      </CardHeader>
      <CardContent>
        {query.error ? (
          <ErrorState error={query.error} onRetry={() => void query.refetch()} />
        ) : !query.data ? (
          <div className="flex flex-col gap-2" aria-busy="true">
            <Skeleton className="h-12" />
            <Skeleton className="h-12" />
          </div>
        ) : query.data.items.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No questions asked in this workspace yet.</p>
        ) : (
          <ul className="flex flex-col gap-1">
            {query.data.items.map((q) => (
              <li key={q.id}>
                <button
                  type="button"
                  onClick={() => onSelect(q)}
                  aria-current={selectedId === q.id ? "true" : undefined}
                  className={cn(
                    "flex w-full flex-col gap-1 rounded-lg border px-3 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    selectedId === q.id ? "border-primary/40 bg-primary/[0.05]" : "border-transparent hover:bg-accent/50",
                  )}
                >
                  <span className="line-clamp-2 text-xs">{q.question}</span>
                  <span className="flex items-center gap-2 text-[10px] text-muted-foreground">
                    {formatDate(q.createdAt, true)}
                    {q.status === "FAILED" ? <Badge variant="destructive">failed</Badge> : q.answer ? <ConfidenceChip confidence={q.answer.confidence} /> : null}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
