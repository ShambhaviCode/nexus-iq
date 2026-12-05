import type { EvidenceItem } from "@nexus/shared";
import { ApiError } from "@/lib/api/client";
import { formatMetric } from "@/lib/format";

export function formatEvidenceValue(e: EvidenceItem): string {
  if (e.value === null) return "—";
  if (typeof e.value === "string") return e.value;
  return formatMetric(e.value, e.unit ?? "count");
}

const FAILURE_MESSAGES: Record<string, string> = {
  AI_PROVIDER_NOT_CONFIGURED: "The AI coach is not configured on this server. An administrator must set ANTHROPIC_API_KEY on the API.",
  AI_PROVIDER_ERROR: "The AI provider returned an error. Nothing was fabricated — try again in a moment.",
  AI_OUTPUT_INVALID: "The model's answer failed evidence validation twice, so it was discarded rather than shown unverified.",
  AI_NO_ANSWER: "The model did not produce a final, evidence-cited answer within the allowed steps.",
  RATE_LIMITED: "Too many AI questions in a short time. Wait a minute and try again.",
  INSUFFICIENT_WORKSPACE_ROLE: "Asking the AI coach requires the Coach role or higher in this workspace.",
  NO_MATCHES_IN_WINDOW: "There are no games for the selected team and filters, so there is no evidence to analyse.",
  VALIDATION_FAILED: "The question could not be submitted. Check the fields and try again.",
};

/** Human message for a failed query code or a thrown API error. */
export function failureMessage(codeOrError: string | unknown): string {
  if (typeof codeOrError === "string") return FAILURE_MESSAGES[codeOrError] ?? `The query failed (${codeOrError}).`;
  if (codeOrError instanceof ApiError) return FAILURE_MESSAGES[codeOrError.code] ?? codeOrError.message;
  return "The request failed. Check your connection and try again.";
}

/** Suggested questions, personalised with the selected team names when present. */
export function suggestedQuestions(focus?: string, opponent?: string, hasDraft = false): string[] {
  const team = opponent ?? focus;
  const out: string[] = [];
  if (team) {
    out.push(`How does ${team} play the first 15 minutes?`);
    out.push(`What should we ban against ${team}?`);
    out.push(`Which objectives does ${team} prioritise, and when?`);
  } else {
    out.push("Which team in our data has the strongest early game?");
  }
  if (focus && opponent) out.push(`Compare ${focus} and ${opponent}: where do we have an edge?`);
  if (hasDraft) out.push("Evaluate the current draft scenario and suggest the next picks.");
  return out;
}
