"use client";
import { BarChart3, Bot, ChevronsUpDown, Database, FileText, LayoutDashboard, Menu, Settings, Swords, Target, Trophy, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useOverview, useWorkspaces } from "@/lib/hooks/queries";
import { cn } from "@/lib/utils";
import { DemoBadge } from "./badges";
import { Logo } from "./brand";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "./ui/dropdown-menu";
import { UserMenu } from "./user-menu";
import { useCurrentWorkspace } from "./workspace-context";

const NAV = [
  { href: "overview", label: "Overview", icon: LayoutDashboard },
  { href: "opponents", label: "Opponents", icon: Target },
  { href: "matches", label: "Matches", icon: Trophy },
  { href: "macro", label: "Macro analytics", icon: BarChart3 },
  { href: "draft", label: "Draft studio", icon: Swords },
  { href: "coach", label: "AI coach", icon: Bot },
  { href: "reports", label: "Reports", icon: FileText },
  { href: "data", label: "Data", icon: Database },
  { href: "settings", label: "Workspace", icon: Settings },
] as const;

function WorkspaceSwitcher() {
  const current = useCurrentWorkspace();
  const all = useWorkspaces();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="glass flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring" aria-label="Switch workspace">
        <span className="min-w-0">
          <span className="block text-[10px] uppercase tracking-widest text-muted-foreground">Workspace</span>
          <span className="block truncate text-sm font-medium">{current.name}</span>
        </span>
        <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-60" align="start">
        <DropdownMenuLabel>Your workspaces</DropdownMenuLabel>
        {(all.data ?? []).map((w) => (
          <DropdownMenuItem key={w.id} asChild>
            <Link href={`/w/${w.id}/overview`} className={cn(w.id === current.id && "text-primary")}>
              {w.name}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const ws = useCurrentWorkspace();
  const pathname = usePathname();
  return (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {NAV.map(({ href, label, icon: Icon }) => {
        const full = `/w/${ws.id}/${href}`;
        const active = pathname === full || pathname.startsWith(`${full}/`);
        return (
          <Link
            key={href}
            href={full}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-muted-foreground transition-all hover:translate-x-0.5 hover:bg-white/[0.04] hover:text-foreground",
              active && "bg-gradient-to-r from-primary/[0.14] to-transparent text-foreground shadow-[inset_0_1px_0_0_oklch(1_0_0/0.05)]",
            )}
          >
            {active ? <span className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-primary shadow-[0_0_12px_var(--primary)]" /> : null}
            <Icon className={cn("size-4 transition-colors", active ? "text-primary drop-shadow-[0_0_6px_var(--primary)]" : "group-hover:text-primary/80")} />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const ws = useCurrentWorkspace();
  const overview = useOverview(ws.id);
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const sidebar = (onNavigate?: () => void) => (
    <div className="flex h-full flex-col gap-5 p-4">
      <Link href="/workspaces" className="px-1" onClick={onNavigate}>
        <Logo animated />
      </Link>
      <WorkspaceSwitcher />
      <NavLinks onNavigate={onNavigate} />
      <div className="mt-auto flex flex-col gap-3">
        {overview.data?.containsDemoData ? (
          <div className="rounded-lg border border-warning/30 bg-warning/5 p-3 text-[11px] leading-relaxed text-muted-foreground">
            <DemoBadge className="mb-1.5" />
            <div>This workspace contains synthetic demo matches.</div>
          </div>
        ) : null}
        <UserMenu />
      </div>
    </div>
  );

  return (
    <div className="flex min-h-dvh">
      <aside className="no-print sticky top-0 hidden h-dvh w-64 shrink-0 border-r border-white/[0.06] bg-background/55 backdrop-blur-xl lg:block">{sidebar()}</aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex items-center justify-between border-b border-border/70 bg-background/80 px-4 py-3 backdrop-blur lg:hidden">
          <Logo />
          <button onClick={() => setOpen(true)} className="rounded-md p-2 hover:bg-accent" aria-label="Open navigation">
            <Menu className="size-5" />
          </button>
        </header>
        {open ? (
          <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
            <div className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
            <div className="absolute inset-y-0 left-0 w-72 border-r border-border bg-background">
              <button onClick={() => setOpen(false)} className="absolute right-3 top-3 rounded-md p-2 hover:bg-accent" aria-label="Close navigation">
                <X className="size-4" />
              </button>
              {sidebar(() => setOpen(false))}
            </div>
          </div>
        ) : null}
        <main key={pathname} className="rise-in mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 md:px-8 md:py-8">{children}</main>
      </div>
    </div>
  );
}
