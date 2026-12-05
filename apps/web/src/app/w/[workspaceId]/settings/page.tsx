"use client";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { AuditPanel } from "@/components/settings/audit-panel";
import { MembersPanel } from "@/components/settings/members-panel";
import { Badge } from "@/components/ui/badge";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";

export default function SettingsPage() {
  const ws = useCurrentWorkspace();
  return (
    <>
      <PageHeader eyebrow="Workspace" title={ws.name} description="Members, roles and the audit trail for this workspace. Every permission shown here is enforced by the API." />
      <dl className="grid gap-3 sm:grid-cols-3">
        {(
          [
            ["Name", ws.name],
            ["Slug", ws.slug],
            ["Created", formatDate(ws.createdAt)],
          ] as const
        ).map(([k, v]) => (
          <div key={k} className="rounded-xl border border-border bg-card/60 p-4">
            <dt className="text-xs text-muted-foreground">{k}</dt>
            <dd className="mt-1 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted-foreground">
        Your role: <Badge variant="default">{ws.role}</Badge>
      </p>
      <SectionTitle>Members</SectionTitle>
      <MembersPanel />
      <SectionTitle>Audit log</SectionTitle>
      <AuditPanel />
    </>
  );
}
