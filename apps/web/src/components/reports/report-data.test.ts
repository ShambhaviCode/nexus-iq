import { goldCurveSeries, macroSectionDataSchema, matchesSectionDataSchema, parseSectionData, windowLabel } from "./report-data";

describe("report section data", () => {
  it("parses valid macro data and rejects malformed payloads", () => {
    const ok = parseSectionData(macroSectionDataSchema, {
      goldDiffCurve: [{ minute: 1, mean: 10, lower: null, upper: null, n: 1 }],
      objectiveTimings: [{ type: "DRAGON", medianSeconds: 400, p25: 350, p75: 500, n: 9, controlRate: 0.5 }],
    });
    expect(ok?.goldDiffCurve).toHaveLength(1);
    expect(parseSectionData(macroSectionDataSchema, { goldDiffCurve: "nope" })).toBeNull();
    expect(parseSectionData(matchesSectionDataSchema, undefined)).toBeNull();
  });

  it("builds a stacked CI band with gaps where bounds are unknown", () => {
    const s = goldCurveSeries([
      { minute: 1, mean: 10.4, lower: null, upper: null, n: 1 },
      { minute: 2, mean: 120.6, lower: 50, upper: 190, n: 8 },
    ]);
    expect(s).toEqual({ minutes: [1, 2], mean: [10, 121], lower: ["-", 50], band: ["-", 140] });
  });

  it("labels analysis windows", () => {
    expect(windowLabel({ games: 1, patches: [] })).toBe("1 game");
    expect(windowLabel({ games: 12, patches: ["26.10", "26.11"] })).toBe("12 games · patches 26.10, 26.11");
  });
});
