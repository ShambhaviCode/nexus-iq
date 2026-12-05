"use client";
import { ArrowRight, LayoutGrid } from "lucide-react";
import Link from "next/link";
import { Logo } from "@/components/brand";
import { EmptyState, QueryBoundary } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { UserMenu } from "@/components/user-menu";
import { formatDate } from "@/lib/format";
import { useWorkspaces } from "@/lib/hooks/queries";

export default function WorkspacesPage() {
  const workspaces = useWorkspaces();
  return (
    <main className="surface-grid min-h-dvh">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-6 py-6">
        <Logo />
        <div className="w-56">
          <UserMenu />
        </div>
      </header>
      <section className="mx-auto max-w-4xl px-6 pb-16 pt-8">
        <h1 className="text-2xl font-semibold tracking-tight">Your workspaces</h1>
        <p className="mt-1 text-sm text-muted-foreground">Each workspace is an isolated roster programme with its own data, drafts and reports.</p>
        <div className="mt-6">
          <QueryBoundary query={workspaces} loading={<Skeleton className="h-40 rounded-xl" />}>
            {(list) =>
              list.length === 0 ? (
                <EmptyState icon={<LayoutGrid className="size-5" />} title="No workspaces" description="You are not a member of any workspace yet. Ask a workspace admin to add you." />
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {list.map((w) => (
                    <li key={w.id}>
                      <Link
                        href={`/w/${w.id}/overview`}
                        className="group flex items-center justify-between rounded-xl border border-border bg-card/70 p-5 transition-colors hover:border-primary/40 hover:bg-card"
                      >
                        <div>
                          <div className="font-medium">{w.name}</div>
                          <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                            <Badge variant="secondary">{w.role}</Badge> created {formatDate(w.createdAt)}
                          </div>
                        </div>
                        <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )
            }
          </QueryBoundary>
        </div>
      </section>
    </main>
  );
}
