import { Inject, Injectable, Logger } from "@nestjs/common";
import {
  type CanonicalMatch,
  type MetricDefinition,
  type NormalizeResponse,
  type TeamComparison,
  type TeamMacroReport,
  type TeamScoutingReport,
  metricDefinitionSchema,
  normalizeResponseSchema,
  teamComparisonSchema,
  teamMacroReportSchema,
  teamScoutingReportSchema,
} from "@nexus/shared";
import { z } from "zod";
import { AppError } from "../common/errors/app-error";
import { APP_CONFIG } from "../config/config.module";
import { type AppConfig } from "../config/env.schema";

export class AnalyticsUnavailableError extends AppError {
  constructor(message = "The analytics service is unavailable") {
    super(503, "ANALYTICS_UNAVAILABLE", message);
  }
}

/** Thrown when the analytics service rejects our input (4xx) — indicates bad data, not an outage. */
export class AnalyticsRejectedError extends AppError {
  constructor(public readonly detail: string) {
    super(422, "ANALYTICS_REJECTED_INPUT", "The analytics service rejected the data");
  }
}

/**
 * HTTP client for apps/analytics. Every response is validated against the shared contract so that a
 * contract drift between the services fails loudly instead of rendering wrong numbers.
 */
@Injectable()
export class AnalyticsClient {
  private readonly logger = new Logger(AnalyticsClient.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  normalize(format: "json" | "csv", content: string): Promise<NormalizeResponse> {
    return this.post("/v1/normalize", { format, content }, normalizeResponseSchema, 4);
  }

  teamScouting(teamId: string, matches: CanonicalMatch[]): Promise<TeamScoutingReport> {
    return this.post("/v1/scouting/team", { teamId, matches }, teamScoutingReportSchema);
  }

  teamMacro(teamId: string, matches: CanonicalMatch[]): Promise<TeamMacroReport> {
    return this.post("/v1/macro/team", { teamId, matches }, teamMacroReportSchema);
  }

  compare(teamIds: [string, string], matches: CanonicalMatch[]): Promise<TeamComparison> {
    return this.post("/v1/compare", { teamIds, matches }, teamComparisonSchema);
  }

  catalog(): Promise<MetricDefinition[]> {
    return this.request("GET", "/v1/metrics/catalog", undefined, z.array(metricDefinitionSchema));
  }

  async health(): Promise<boolean> {
    try {
      const res = await fetch(new URL("/health", this.config.ANALYTICS_BASE_URL), { signal: AbortSignal.timeout(2000) });
      return res.ok;
    } catch {
      return false;
    }
  }

  private post<T>(path: string, body: unknown, schema: z.ZodType<T>, timeoutMultiplier = 1): Promise<T> {
    return this.request("POST", path, body, schema, timeoutMultiplier);
  }

  private async request<T>(method: "GET" | "POST", path: string, body: unknown, schema: z.ZodType<T>, timeoutMultiplier = 1): Promise<T> {
    const url = new URL(path, this.config.ANALYTICS_BASE_URL);
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(this.config.ANALYTICS_TIMEOUT_MS * timeoutMultiplier),
      });
    } catch (err) {
      this.logger.error({ err, path }, "Analytics request failed");
      throw new AnalyticsUnavailableError();
    }
    const text = await res.text();
    if (res.status >= 400 && res.status < 500) {
      this.logger.warn({ path, status: res.status }, "Analytics rejected input");
      throw new AnalyticsRejectedError(text.slice(0, 2000));
    }
    if (!res.ok) {
      this.logger.error({ path, status: res.status }, "Analytics returned an error");
      throw new AnalyticsUnavailableError();
    }
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new AnalyticsUnavailableError("The analytics service returned invalid JSON");
    }
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      this.logger.error({ path, issues: parsed.error.issues.slice(0, 5) }, "Analytics response violated the contract");
      throw new AnalyticsUnavailableError("The analytics service returned data that violates the contract");
    }
    return parsed.data;
  }
}
