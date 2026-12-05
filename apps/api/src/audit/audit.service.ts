import { Injectable, Logger } from "@nestjs/common";
import { AuditLogRepository } from "../persistence/repositories";
import type { AuditLogEntry, JsonObject, JsonValue } from "../persistence/records";

export const AuditAction = {
  UserRegistered: "auth.user.registered",
  LoginSucceeded: "auth.login.succeeded",
  LoginFailed: "auth.login.failed",
  TokenRefreshed: "auth.session.refreshed",
  RefreshTokenReuseDetected: "auth.refresh_token.reuse_detected",
  LoggedOut: "auth.session.logged_out",
  WorkspaceCreated: "workspace.created",
  MemberAdded: "workspace.member.added",
  MemberRoleChanged: "workspace.member.role_changed",
  MemberRemoved: "workspace.member.removed",
  ImportCreated: "data.import.created",
  ImportRetried: "data.import.retried",
  DraftScenarioSaved: "draft.scenario.saved",
  DraftScenarioDeleted: "draft.scenario.deleted",
  ReportGenerated: "report.generated",
  ReportDeleted: "report.deleted",
  IntelligenceQueried: "intelligence.query",
} as const;
export type AuditActionName = (typeof AuditAction)[keyof typeof AuditAction];

/** Keys whose values are dropped from audit metadata regardless of nesting depth. */
const SECRET_KEY_PATTERN = /pass(word)?|secret|token|authorization|cookie|hash|api[-_]?key|credential/i;

/**
 * Produces JSON-safe metadata: secret-looking keys are redacted at any depth, long strings and
 * arrays are truncated, Dates become ISO strings, and non-JSON values are dropped.
 */
export function sanitizeAuditMetadata(value: unknown, depth = 0): JsonValue | undefined {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null) return null;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((v) => sanitizeAuditMetadata(v, depth + 1) ?? null);
  }
  if (typeof value === "object") {
    const out: JsonObject = {};
    for (const [k, v] of Object.entries(value)) {
      if (SECRET_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
        continue;
      }
      const sanitized = sanitizeAuditMetadata(v, depth + 1);
      if (sanitized !== undefined) out[k] = sanitized;
    }
    return out;
  }
  return undefined; // functions, symbols, undefined
}

function sanitizeObject(value: Record<string, unknown>): JsonObject {
  const result = sanitizeAuditMetadata(value);
  return result !== null && typeof result === "object" && !Array.isArray(result) ? result : {};
}

/** Callers may pass arbitrary metadata; it is sanitised into JSON before persisting. */
export type AuditFields = Omit<AuditLogEntry, "action" | "metadata"> & { metadata?: Record<string, unknown> | null };

export interface RequestMeta {
  requestId?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly repo: AuditLogRepository) {}

  /** Builds a sanitised entry; used directly by repositories that must write audit rows inside a transaction. */
  static entry(action: AuditActionName, fields: AuditFields, meta?: RequestMeta): AuditLogEntry {
    return {
      ...fields,
      action,
      metadata: fields.metadata ? sanitizeObject(fields.metadata) : null,
      requestId: meta?.requestId ?? null,
      ipAddress: meta?.ipAddress ?? null,
      userAgent: meta?.userAgent?.slice(0, 512) ?? null,
    };
  }

  /**
   * Writes an audit entry. Failure to audit security events is logged loudly but does not fail
   * the user's request (availability over completeness); membership changes are written transactionally
   * by their repositories instead.
   */
  async record(action: AuditActionName, fields: AuditFields, meta?: RequestMeta): Promise<void> {
    try {
      await this.repo.insert(AuditService.entry(action, fields, meta));
    } catch (err) {
      this.logger.error({ err, action }, "Failed to write audit log entry");
    }
  }
}
