"use client";
import { zodResolver } from "@hookform/resolvers/zod";
import { type AddWorkspaceMemberRequest, WORKSPACE_ROLES, WORKSPACE_ROLE_RANK, type WorkspaceRole, addWorkspaceMemberRequestSchema } from "@nexus/shared";
import { Loader2, LogOut, Trash2, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { QueryBoundary } from "@/components/states";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCurrentWorkspace } from "@/components/workspace-context";
import { formatDate } from "@/lib/format";
import { useMe } from "@/lib/hooks/queries";
import { useAddMember, useMembers, useRemoveMember, useUpdateMember } from "@/lib/hooks/settings";
import { ConfirmDialog } from "./confirm-dialog";
import { describeApiError } from "./errors";

const ROLE_LABEL: Record<WorkspaceRole, string> = { OWNER: "Owner", ADMIN: "Admin", ANALYST: "Analyst", COACH: "Coach", VIEWER: "Viewer" };

/** Roles the current user may grant (mirrors the API rule: owners anything, others strictly below themselves). */
function assignableRoles(myRole: WorkspaceRole): WorkspaceRole[] {
  return WORKSPACE_ROLES.filter((r) => myRole === "OWNER" || WORKSPACE_ROLE_RANK[r] < WORKSPACE_ROLE_RANK[myRole]);
}

function AddMemberForm({ workspaceId, roles }: { workspaceId: string; roles: WorkspaceRole[] }) {
  const add = useAddMember(workspaceId);
  const [error, setError] = useState<string | null>(null);
  const form = useForm<AddWorkspaceMemberRequest>({ resolver: zodResolver(addWorkspaceMemberRequestSchema), defaultValues: { email: "", role: "VIEWER" } });
  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    add.mutate(values, {
      onSuccess: (m) => {
        toast.success(`${m.displayName} added as ${ROLE_LABEL[m.role]}`);
        form.reset({ email: "", role: values.role });
      },
      onError: (e) => setError(describeApiError(e, "Could not add the member.")),
    });
  });
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 rounded-xl border border-border bg-card/60 p-4 md:flex-row md:items-end">
      <div className="flex flex-1 flex-col gap-1.5">
        <Label htmlFor="member-email">Email of an existing Nexus IQ account</Label>
        <Input id="member-email" type="email" autoComplete="off" aria-invalid={!!form.formState.errors.email} {...form.register("email")} />
        {form.formState.errors.email ? <p className="text-xs text-destructive">{form.formState.errors.email.message}</p> : null}
      </div>
      <div className="flex w-full flex-col gap-1.5 md:w-40">
        <Label htmlFor="member-role">Role</Label>
        <Controller
          control={form.control}
          name="role"
          render={({ field }) => (
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="member-role" aria-label="Role">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {roles.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        />
      </div>
      <Button type="submit" disabled={add.isPending}>
        {add.isPending ? <Loader2 className="animate-spin" /> : <UserPlus />} Add member
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive md:basis-full">
          {error}
        </p>
      ) : null}
    </form>
  );
}

export function MembersPanel() {
  const ws = useCurrentWorkspace();
  const router = useRouter();
  const me = useMe();
  const members = useMembers(ws.id);
  const update = useUpdateMember(ws.id);
  const remove = useRemoveMember(ws.id);
  const [pendingRemoval, setPendingRemoval] = useState<{ userId: string; name: string; self: boolean } | null>(null);
  const isAdmin = WORKSPACE_ROLE_RANK[ws.role] >= WORKSPACE_ROLE_RANK.ADMIN;
  const roles = assignableRoles(ws.role);
  const canManage = (target: WorkspaceRole) => isAdmin && (ws.role === "OWNER" || WORKSPACE_ROLE_RANK[target] < WORKSPACE_ROLE_RANK[ws.role]);

  const changeRole = (userId: string, role: WorkspaceRole) =>
    update.mutate(
      { userId, role },
      { onSuccess: () => toast.success(`Role changed to ${ROLE_LABEL[role]}`), onError: (e) => toast.error(describeApiError(e, "Could not change the role.")) },
    );

  const confirmRemoval = () => {
    if (!pendingRemoval) return;
    const { userId, self, name } = pendingRemoval;
    remove.mutate(userId, {
      onSuccess: () => {
        setPendingRemoval(null);
        if (self) {
          toast.success(`You left ${ws.name}`);
          router.replace("/workspaces");
        } else toast.success(`${name} removed`);
      },
      onError: (e) => {
        setPendingRemoval(null);
        toast.error(describeApiError(e, "Could not remove the member."));
      },
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {isAdmin ? <AddMemberForm workspaceId={ws.id} roles={roles} /> : null}
      <QueryBoundary query={members} loading={<Skeleton className="h-40 rounded-xl" />}>
        {(page) => (
          <div className="rounded-xl border border-border bg-card/60">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Member</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {page.items.map((m) => {
                  const self = m.userId === me.data?.id;
                  const manageable = !self && canManage(m.role);
                  return (
                    <TableRow key={m.userId}>
                      <TableCell>
                        <div className="font-medium">
                          {m.displayName} {self ? <Badge variant="secondary">You</Badge> : null}
                        </div>
                        <div className="text-xs text-muted-foreground">{m.email}</div>
                      </TableCell>
                      <TableCell>
                        {manageable ? (
                          <Select value={m.role} onValueChange={(v) => WORKSPACE_ROLES.forEach((r) => r === v && changeRole(m.userId, r))} disabled={update.isPending}>
                            <SelectTrigger className="h-8 w-32" aria-label={`Role of ${m.displayName}`}>
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {roles.map((r) => (
                                <SelectItem key={r} value={r}>
                                  {ROLE_LABEL[r]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Badge variant={m.role === "OWNER" ? "default" : "outline"}>{ROLE_LABEL[m.role]}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{formatDate(m.createdAt)}</TableCell>
                      <TableCell className="text-right">
                        {self ? (
                          <Button size="sm" variant="ghost" onClick={() => setPendingRemoval({ userId: m.userId, name: m.displayName, self: true })}>
                            <LogOut /> Leave
                          </Button>
                        ) : manageable ? (
                          <Button size="sm" variant="ghost" aria-label={`Remove ${m.displayName}`} onClick={() => setPendingRemoval({ userId: m.userId, name: m.displayName, self: false })}>
                            <Trash2 /> Remove
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </QueryBoundary>
      <ConfirmDialog
        open={pendingRemoval !== null}
        onOpenChange={(o) => !o && setPendingRemoval(null)}
        title={pendingRemoval?.self ? `Leave ${ws.name}?` : `Remove ${pendingRemoval?.name ?? ""}?`}
        description={
          pendingRemoval?.self
            ? "You will lose access to this workspace's data, drafts and reports until an admin adds you again."
            : "They will immediately lose access to this workspace. This is recorded in the audit log."
        }
        confirmLabel={pendingRemoval?.self ? "Leave workspace" : "Remove"}
        pending={remove.isPending}
        onConfirm={confirmRemoval}
      />
    </div>
  );
}
