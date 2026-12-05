"use client";
import { AlertTriangle, Inbox, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { ApiError } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import { Button } from "./ui/button";
import { Skeleton } from "./ui/skeleton";

export function ErrorState({ error, onRetry, className }: { error: unknown; onRetry?: () => void; className?: string }) {
  const api = error instanceof ApiError ? error : null;
  return (
    <div role="alert" className={cn("flex flex-col items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/5 p-5", className)}>
      <div className="flex items-center gap-2 text-sm font-medium text-destructive">
        <AlertTriangle className="size-4" />
        {api?.message ?? "Something went wrong."}
      </div>
      <div className="text-xs text-muted-foreground">
        {api ? (
          <>
            Code <span className="font-mono text-foreground/80">{api.code}</span>
            {api.requestId ? (
              <>
                {" "}· Request <span className="font-mono text-foreground/80">{api.requestId}</span>
              </>
            ) : null}
          </>
        ) : (
          "Check your connection and try again."
        )}
      </div>
      {onRetry ? (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RotateCcw /> Retry
        </Button>
      ) : null}
    </div>
  );
}

export function EmptyState({ icon, title, description, action, className }: { icon?: ReactNode; title: string; description: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-border px-6 py-14 text-center", className)}>
      <div className="flex size-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground">{icon ?? <Inbox className="size-5" />}</div>
      <div className="text-sm font-medium">{title}</div>
      <div className="max-w-md text-sm text-muted-foreground">{description}</div>
      {action}
    </div>
  );
}

export function CardsSkeleton({ count = 4, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2 lg:grid-cols-4", className)} aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-24 rounded-xl" />
      ))}
    </div>
  );
}

export function BlockSkeleton({ className }: { className?: string }) {
  return <Skeleton aria-busy="true" aria-label="Loading" className={cn("h-64 rounded-xl", className)} />;
}

/** Renders loading / error / content for a TanStack query result. */
export function QueryBoundary<T>({
  query,
  loading,
  children,
}: {
  query: { data: T | undefined; isPending: boolean; error: unknown; refetch: () => unknown };
  loading?: ReactNode;
  children: (data: T) => ReactNode;
}) {
  if (query.error) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.isPending || query.data === undefined) return <>{loading ?? <BlockSkeleton />}</>;
  return <>{children(query.data)}</>;
}
