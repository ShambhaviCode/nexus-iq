import { formatDuration, formatMetric, pct } from "./format";

describe("formatMetric", () => {
  it.each([
    [0.6234, "ratio", "62.3%"],
    [1, "ratio", "100%"],
    [0, "ratio", "0%"],
    [-457.4, "gold", "-457"],
    [1086, "gold", "+1,086"],
    [0.031, "ratio_delta", "+3.1 pp"],
    [1925, "seconds", "32:05"],
    [8.456, "per_minute", "8.46"],
    [13, "count", "13"],
    [3.456, "number", "3.46"],
  ])("%s %s → %s", (v, unit, out) => {
    expect(formatMetric(v, unit)).toBe(out);
  });

  it("never invents a value for missing data", () => {
    expect(formatMetric(null, "ratio")).toBe("—");
    expect(formatMetric(undefined, "gold")).toBe("—");
  });

  it("formats durations and percentages", () => {
    expect(formatDuration(59)).toBe("0:59");
    expect(pct(3, 4)).toBe("75%");
    expect(pct(1, 0)).toBe("—");
  });
});
