"use client";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ErrorState } from "@/components/states";
import { Skeleton } from "@/components/ui/skeleton";
import { WorkspaceProvider } from "@/components/workspace-context";
import { useWorkspace } from "@/lib/hooks/queries";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const ws = useWorkspace(workspaceId);
  if (ws.error) {
    return (
      <div className="mx-auto max-w-lg p-10">
        <ErrorState error={ws.error} onRetry={() => void ws.refetch()} />
      </div>
    );
  }
  if (!ws.data) {
    return (
      <div className="flex min-h-dvh">
        <Skeleton className="hidden h-dvh w-64 rounded-none lg:block" />
        <div className="flex-1 p-8">
          <Skeleton className="mb-6 h-10 w-72" />
          <Skeleton className="h-96 rounded-xl" />
        </div>
      </div>
    );
  }
  return (
    <WorkspaceProvider value={ws.data}>
      <AppShell>{children}</AppShell>
    </WorkspaceProvider>
  );
}
