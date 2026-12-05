import { CSRF, type RegisteredUser, type TestContext, bearer, createTestApp, registerUser } from "./support/test-app";
import { WorkspaceAccessService } from "../src/workspaces/workspace-access.service";
import { WorkspacesService } from "../src/workspaces/workspaces.service";
import { ForbiddenError } from "../src/common/errors/app-error";

describe(`workspaces & isolation (persistence=${process.env["TEST_PERSISTENCE"] ?? "memory"})`, () => {
  let ctx: TestContext;
  let alice: RegisteredUser;
  let bob: RegisteredUser;

  beforeAll(async () => {
    ctx = await createTestApp();
  });
  afterAll(async () => ctx.close());
  beforeEach(async () => {
    await ctx.reset();
    alice = await registerUser(ctx, "alice");
    bob = await registerUser(ctx, "bob");
  });

  const addMember = (actor: RegisteredUser, workspaceId: string, email: string, role: string) =>
    ctx.http().post(`/v1/workspaces/${workspaceId}/members`).set(bearer(actor.accessToken)).set(CSRF).send({ email, role });

  it("lists only the caller's workspaces", async () => {
    const res = await ctx.http().get("/v1/workspaces").set(bearer(alice.accessToken)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ id: alice.workspaceId, role: "OWNER", slug: "main" });
  });

  describe("cross-workspace isolation", () => {
    it("returns 404 (not 403) for every route of a workspace the caller does not belong to", async () => {
      const ws = alice.workspaceId;
      const attempts = [
        ctx.http().get(`/v1/workspaces/${ws}`).set(bearer(bob.accessToken)),
        ctx.http().get(`/v1/workspaces/${ws}/members`).set(bearer(bob.accessToken)),
        ctx.http().get(`/v1/workspaces/${ws}/audit-logs`).set(bearer(bob.accessToken)),
        addMember(bob, ws, bob.email, "OWNER"),
        ctx.http().patch(`/v1/workspaces/${ws}/members/${alice.userId}`).set(bearer(bob.accessToken)).set(CSRF).send({ role: "VIEWER" }),
        ctx.http().delete(`/v1/workspaces/${ws}/members/${alice.userId}`).set(bearer(bob.accessToken)).set(CSRF),
      ];
      for (const res of await Promise.all(attempts)) {
        expect(res.status).toBe(404);
        expect(res.body.code).toBe("WORKSPACE_NOT_FOUND");
      }
      // nothing changed
      const members = await ctx.http().get(`/v1/workspaces/${ws}/members`).set(bearer(alice.accessToken)).expect(200);
      expect(members.body.total).toBe(1);
    });

    it("treats malformed and non-existent workspace ids identically", async () => {
      const a = await ctx.http().get("/v1/workspaces/not-a-uuid").set(bearer(alice.accessToken)).expect(404);
      const b = await ctx.http().get("/v1/workspaces/0197a000-0000-7000-8000-000000000000").set(bearer(alice.accessToken)).expect(404);
      expect(a.body.code).toBe(b.body.code);
    });

    it("cannot create a workspace in another user's organization", async () => {
      const res = await ctx
        .http()
        .post("/v1/workspaces")
        .set(bearer(bob.accessToken))
        .set(CSRF)
        .send({ organizationId: alice.organizationId, name: "Intrusion", slug: "intrusion" })
        .expect(404);
      expect(res.body.code).toBe("ORGANIZATION_NOT_FOUND");
    });
  });

  describe("RBAC", () => {
    it("viewers can read but not manage", async () => {
      await addMember(alice, alice.workspaceId, bob.email, "VIEWER").expect(201);
      await ctx.http().get(`/v1/workspaces/${alice.workspaceId}`).set(bearer(bob.accessToken)).expect(200);
      await ctx.http().get(`/v1/workspaces/${alice.workspaceId}/members`).set(bearer(bob.accessToken)).expect(200);

      const add = await addMember(bob, alice.workspaceId, alice.email, "VIEWER").expect(403);
      expect(add.body.code).toBe("INSUFFICIENT_WORKSPACE_ROLE");
      await ctx.http().get(`/v1/workspaces/${alice.workspaceId}/audit-logs`).set(bearer(bob.accessToken)).expect(403);
    });

    it("admins cannot grant OWNER or manage owners", async () => {
      await addMember(alice, alice.workspaceId, bob.email, "ADMIN").expect(201);
      const carol = await registerUser(ctx, "carol");
      const grant = await addMember(bob, alice.workspaceId, carol.email, "OWNER").expect(403);
      expect(grant.body.code).toBe("CANNOT_ASSIGN_ROLE");
      const demote = await ctx
        .http()
        .patch(`/v1/workspaces/${alice.workspaceId}/members/${alice.userId}`)
        .set(bearer(bob.accessToken))
        .set(CSRF)
        .send({ role: "VIEWER" })
        .expect(403);
      expect(demote.body.code).toBe("CANNOT_MANAGE_MEMBER");
      // but can add an analyst
      await addMember(bob, alice.workspaceId, carol.email, "ANALYST").expect(201);
    });

    it("enforces authorization in the service layer, independent of the HTTP guard", async () => {
      await addMember(alice, alice.workspaceId, bob.email, "VIEWER").expect(201);
      const access = ctx.app.get(WorkspaceAccessService);
      const service = ctx.app.get(WorkspacesService);
      const viewerScope = await access.resolve(bob.userId, alice.workspaceId);
      await expect(service.addMember(viewerScope, "x@example.test", "VIEWER", {})).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.listAuditLogs(viewerScope, 1, 10)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(access.resolve(bob.userId, bob.workspaceId)).resolves.toMatchObject({ role: "OWNER" });
    });

    it("never leaves a workspace without an owner", async () => {
      const demote = await ctx
        .http()
        .patch(`/v1/workspaces/${alice.workspaceId}/members/${alice.userId}`)
        .set(bearer(alice.accessToken))
        .set(CSRF)
        .send({ role: "ADMIN" })
        .expect(409);
      expect(demote.body.code).toBe("LAST_OWNER");
      const leave = await ctx.http().delete(`/v1/workspaces/${alice.workspaceId}/members/${alice.userId}`).set(bearer(alice.accessToken)).set(CSRF).expect(409);
      expect(leave.body.code).toBe("LAST_OWNER");

      await addMember(alice, alice.workspaceId, bob.email, "OWNER").expect(201);
      await ctx.http().delete(`/v1/workspaces/${alice.workspaceId}/members/${alice.userId}`).set(bearer(alice.accessToken)).set(CSRF).expect(204);
      await ctx.http().get(`/v1/workspaces/${alice.workspaceId}`).set(bearer(alice.accessToken)).expect(404);
    });

    it("rejects duplicate membership and unknown users", async () => {
      await addMember(alice, alice.workspaceId, bob.email, "COACH").expect(201);
      expect((await addMember(alice, alice.workspaceId, bob.email, "COACH").expect(409)).body.code).toBe("ALREADY_MEMBER");
      expect((await addMember(alice, alice.workspaceId, "nobody@example.test", "COACH").expect(404)).body.code).toBe("USER_NOT_FOUND");
    });
  });

  it("audits membership changes with actor and target, readable by admins only", async () => {
    await addMember(alice, alice.workspaceId, bob.email, "VIEWER").expect(201);
    await ctx
      .http()
      .patch(`/v1/workspaces/${alice.workspaceId}/members/${bob.userId}`)
      .set(bearer(alice.accessToken))
      .set(CSRF)
      .send({ role: "ANALYST" })
      .expect(200);
    const res = await ctx.http().get(`/v1/workspaces/${alice.workspaceId}/audit-logs`).set(bearer(alice.accessToken)).expect(200);
    const items = res.body.items as { action: string; actorUserId: string; entityId: string; metadata: Record<string, unknown> }[];
    expect(items[0]).toMatchObject({ action: "workspace.member.role_changed", actorUserId: alice.userId, entityId: bob.userId, metadata: { from: "VIEWER", to: "ANALYST" } });
    expect(items.some((i) => i.action === "workspace.member.added")).toBe(true);
    // bob's own workspace audit is not visible from alice's
    expect(items.every((i) => i.action !== "auth.user.registered" || i.actorUserId === alice.userId)).toBe(true);
  });

  it("creates additional workspaces for organization owners", async () => {
    const res = await ctx
      .http()
      .post("/v1/workspaces")
      .set(bearer(alice.accessToken))
      .set(CSRF)
      .send({ organizationId: alice.organizationId, name: "Academy", slug: "academy" })
      .expect(201);
    expect(res.body).toMatchObject({ role: "OWNER", slug: "academy" });
    const dup = await ctx
      .http()
      .post("/v1/workspaces")
      .set(bearer(alice.accessToken))
      .set(CSRF)
      .send({ organizationId: alice.organizationId, name: "Academy 2", slug: "academy" })
      .expect(409);
    expect(dup.body.code).toBe("WORKSPACE_SLUG_TAKEN");
  });
});
