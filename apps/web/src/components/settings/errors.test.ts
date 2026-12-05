import { ApiError } from "@/lib/api/client";
import { describeApiError, humanizeAction } from "./errors";

describe("describeApiError", () => {
  it("maps known codes to precise guidance", () => {
    expect(describeApiError(new ApiError(409, "LAST_OWNER", "x"))).toContain("at least one owner");
    expect(describeApiError(new ApiError(404, "USER_NOT_FOUND", "x"))).toContain("register first");
  });
  it("lists field errors for validation failures", () => {
    const e = new ApiError(400, "VALIDATION_FAILED", "Request validation failed", undefined, [{ path: "email", message: "Invalid email" }]);
    expect(describeApiError(e)).toBe("email: Invalid email");
  });
  it("falls back to server title or generic text", () => {
    expect(describeApiError(new ApiError(418, "TEAPOT", "I'm a teapot"))).toBe("I'm a teapot");
    expect(describeApiError(new Error("boom"), "Could not save")).toBe("Could not save");
  });
});

describe("humanizeAction", () => {
  it("splits area and label", () => {
    expect(humanizeAction("workspace.member.role_changed")).toEqual({ area: "workspace", label: "Member role changed" });
    expect(humanizeAction("auth.login.failed")).toEqual({ area: "auth", label: "Login failed" });
    expect(humanizeAction("standalone")).toEqual({ area: "standalone", label: "Standalone" });
  });
});
