import { comparePatch, patchSummary } from "./patch";

describe("patch helpers", () => {
  it("sorts versions numerically", () => {
    expect(["15.10", "15.2", "16.1", "15.9"].sort(comparePatch)).toEqual(["15.2", "15.9", "15.10", "16.1"]);
  });
  it("summarises long lists as a range", () => {
    expect(patchSummary(["15.10", "15.2", "16.17", "15.9"])).toBe("15.2 – 16.17 · 4 patches");
    expect(patchSummary(["26.10", "26.9"])).toBe("26.9, 26.10");
  });
});
