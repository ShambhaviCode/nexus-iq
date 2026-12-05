"use client";
import { CheckCircle2, CircleSlash } from "lucide-react";
import { QueryBoundary } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useProviders } from "@/lib/hooks/data";

/** Provider availability exactly as the API reports it — an unconfigured provider is never shown as working. */
export function ProvidersPanel({ workspaceId }: { workspaceId: string }) {
  const providers = useProviders(workspaceId);
  return (
    <QueryBoundary query={providers} loading={<Skeleton className="h-28 rounded-xl" />}>
      {(list) => (
        <div className="grid gap-3 md:grid-cols-3">
          {list.map((p) => (
            <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card/70 p-4" data-testid={`provider-${p.id}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium">{p.name}</span>
                {p.status === "AVAILABLE" ? (
                  <Badge>
                    <CheckCircle2 className="size-3" /> Available
                  </Badge>
                ) : (
                  <Badge variant="secondary">
                    <CircleSlash className="size-3" /> Not configured
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">{p.description}</p>
              {p.reason ? <p className="text-xs text-warning">{p.reason}</p> : null}
            </div>
          ))}
        </div>
      )}
    </QueryBoundary>
  );
}
