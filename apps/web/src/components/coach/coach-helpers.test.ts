import type { EvidenceItem } from "@nexus/shared";
import { ApiError } from "@/lib/api/client";
import { failureMessage, formatEvidenceValue, suggestedQuestions } from "./coach-helpers";

const base: EvidenceItem = { id: "E1", kind: "metric", label: "Win rate", subject: "Team", value: 0.62, unit: "ratio", sampleSize: 13, coverage: 1, confidence: "high", sourceMatchIds: [], metricId: "results.win_rate" };

describe("coach helpers", () => {
  it("formats evidence values by unit and passes strings through", () => {
    expect(formatEvidenceValue(base)).toBe("62.0%");
    expect(formatEvidenceValue({ ...base, value: "BLUE BAN Azir", unit: null })).toBe("BLUE BAN Azir");
    expect(formatEvidenceValue({ ...base, value: null })).toBe("—");
    expect(formatEvidenceValue({ ...base, value: 7, unit: null })).toBe("7");
  });

  it("maps failure codes and API errors to clear messages", () => {
    expect(failureMessage("AI_OUTPUT_INVALID")).toContain("discarded");
    expect(failureMessage("SOMETHING_NEW")).toContain("SOMETHING_NEW");
    expect(failureMessage(new ApiError(503, "AI_PROVIDER_NOT_CONFIGURED", "x"))).toContain("ANTHROPIC_API_KEY");
    expect(failureMessage(new ApiError(400, "OTHER", "server says no"))).toBe("server says no");
    expect(failureMessage(new Error("boom"))).toContain("connection");
  });

  it("personalises suggestions", () => {
    expect(suggestedQuestions(undefined, "Cinder Vale")[0]).toContain("Cinder Vale");
    expect(suggestedQuestions("Us", "Them").some((q) => q.startsWith("Compare Us and Them"))).toBe(true);
    expect(suggestedQuestions(undefined, undefined, true).some((q) => q.includes("draft"))).toBe(true);
  });
});
