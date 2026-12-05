import { ApiError } from "@/lib/api/client";

const MESSAGES: Record<string, string> = {
  LAST_OWNER: "A workspace must keep at least one owner. Promote another member to Owner first.",
  CANNOT_ASSIGN_ROLE: "You can only assign roles lower than your own.",
  CANNOT_MANAGE_MEMBER: "You can only manage members with a lower role than yours.",
  USER_NOT_FOUND: "No active Nexus IQ account exists for that email. Ask them to register first.",
  ALREADY_MEMBER: "That person is already a member of this workspace.",
  INSUFFICIENT_WORKSPACE_ROLE: "Your role does not allow this action.",
  MEMBER_NOT_FOUND: "That member is no longer in this workspace.",
  IMPORT_NOT_RETRYABLE: "Only failed imports can be retried.",
  DEMO_DATASET_UNAVAILABLE: "The demo dataset is not configured on this server.",
  IMPORT_TOO_LARGE: "The file exceeds the server's upload limit.",
  NO_MATCHES_IN_WINDOW: "No games for this team match the selected filters.",
  ANALYTICS_UNAVAILABLE: "The analytics service is unavailable. Try again shortly.",
  RATE_LIMITED: "Too many requests. Wait a moment and try again.",
};

/** User-facing message for an API failure; falls back to the server's title. */
export function describeApiError(error: unknown, fallback = "Something went wrong."): string {
  if (error instanceof ApiError) {
    if (error.code === "VALIDATION_FAILED" && error.fieldErrors.length) {
      return error.fieldErrors.map((f) => `${f.path}: ${f.message}`).join("; ");
    }
    return MESSAGES[error.code] ?? error.message;
  }
  return fallback;
}

/** "workspace.member.role_changed" → "Member role changed" (area kept separately). */
export function humanizeAction(action: string): { area: string; label: string } {
  const [area = "", ...rest] = action.split(".");
  const label = rest.join(" ").replace(/_/g, " ").trim();
  const text = label || area;
  return { area, label: text.charAt(0).toUpperCase() + text.slice(1) };
}
