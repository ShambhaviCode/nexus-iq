import { formatBytes, isActiveImport, validateImportFile } from "./file-validation";

describe("validateImportFile", () => {
  it("accepts json and csv by extension (case-insensitive)", () => {
    expect(validateImportFile({ name: "games.JSON", size: 10 })).toEqual({ ok: true, format: "json" });
    expect(validateImportFile({ name: "rows.csv", size: 10 })).toEqual({ ok: true, format: "csv" });
  });
  it("rejects other extensions, empty and oversize files", () => {
    expect(validateImportFile({ name: "data.xlsx", size: 10 }).ok).toBe(false);
    expect(validateImportFile({ name: "a.json", size: 0 })).toEqual({ ok: false, message: "The file is empty." });
    const big = validateImportFile({ name: "a.json", size: 16 * 1024 * 1024 });
    expect(big.ok).toBe(false);
    if (!big.ok) expect(big.message).toContain("15.0 MB");
  });
  it("formats sizes and classifies statuses", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(isActiveImport("PROCESSING")).toBe(true);
    expect(isActiveImport("COMPLETED_WITH_ERRORS")).toBe(false);
  });
});
