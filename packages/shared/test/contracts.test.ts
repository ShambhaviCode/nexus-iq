import { hasAtLeastRole, loginRequestSchema, registerRequestSchema, slugify, slugSchema, paginationQuerySchema } from "../src";

describe("auth contracts", () => {
  it("normalises email to lower case and trims", () => {
    const r = registerRequestSchema.parse({
      email: "  Coach@Team.GG ",
      password: "correct horse battery",
      displayName: "Coach",
      organizationName: "Team GG",
    });
    expect(r.email).toBe("coach@team.gg");
  });

  it("rejects short passwords", () => {
    const r = registerRequestSchema.safeParse({ email: "a@b.co", password: "short", displayName: "x", organizationName: "Org" });
    expect(r.success).toBe(false);
  });

  it("rejects malformed email on login", () => {
    expect(loginRequestSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });
});

describe("workspace roles", () => {
  it.each([
    ["OWNER", "ADMIN", true],
    ["ADMIN", "ADMIN", true],
    ["ANALYST", "ADMIN", false],
    ["VIEWER", "COACH", false],
    ["COACH", "VIEWER", true],
  ] as const)("%s at least %s -> %s", (actual, required, expected) => {
    expect(hasAtLeastRole(actual, required)).toBe(expected);
  });
});

describe("slugs and pagination", () => {
  it("slugifies unicode and punctuation", () => {
    expect(slugify("Équipe Ñova — Academy!!")).toBe("equipe-nova-academy");
    expect(slugSchema.safeParse(slugify("Équipe Ñova — Academy!!")).success).toBe(true);
  });
  it("returns empty string when nothing usable remains", () => {
    expect(slugify("!!!")).toBe("");
  });
  it("coerces and bounds pagination", () => {
    expect(paginationQuerySchema.parse({ page: "2", pageSize: "50" })).toEqual({ page: 2, pageSize: 50 });
    expect(paginationQuerySchema.safeParse({ pageSize: "1000" }).success).toBe(false);
  });
});
