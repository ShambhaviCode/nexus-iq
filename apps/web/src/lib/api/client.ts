import { problemSchema } from "@nexus/shared";
import type { z } from "zod";

/** Error carrying the API's RFC 9457 problem details (code + requestId shown in error states). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
    readonly fieldErrors: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class SessionExpiredError extends ApiError {
  constructor() {
    super(401, "SESSION_EXPIRED", "Your session has ended. Please sign in again.");
  }
}

const RETRYABLE_AUTH = new Set(["ACCESS_TOKEN_EXPIRED", "AUTHENTICATION_REQUIRED", "SESSION_REVOKED", "INVALID_ACCESS_TOKEN"]);
const BASE = "/api";

let refreshing: Promise<void> | null = null;

/** Single-flight refresh: concurrent 401s share one refresh request. */
function refreshSession(): Promise<void> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/v1/auth/refresh`, { method: "POST", headers: { "x-nexus-csrf": "1", "content-type": "application/json" }, body: "{}" });
      if (res.status === 409) {
        // Another tab rotated the cookie moments ago; the browser now holds the new one.
        await new Promise((r) => setTimeout(r, 250));
        return;
      }
      if (!res.ok) throw new SessionExpiredError();
    } finally {
      setTimeout(() => (refreshing = null), 0);
    }
  })();
  return refreshing;
}

async function toError(res: Response): Promise<ApiError> {
  const text = await res.text();
  try {
    const parsed = problemSchema.safeParse(JSON.parse(text));
    if (parsed.success) return new ApiError(res.status, parsed.data.code, parsed.data.title, parsed.data.requestId, parsed.data.errors ?? []);
  } catch {
    /* non-JSON error body */
  }
  return new ApiError(res.status, res.status >= 500 ? "SERVER_ERROR" : "HTTP_ERROR", res.status >= 500 ? "The server could not complete the request." : `Request failed (${res.status})`);
}

interface RequestOptions {
  body?: unknown;
  form?: FormData;
  /** Skip the automatic refresh-and-retry (used by auth endpoints). */
  noRefresh?: boolean;
}

/** Performs the request with CSRF header and one refresh-and-retry on expired sessions; throws ApiError on failure. */
async function execute(method: string, path: string, opts: RequestOptions): Promise<Response> {
  const doFetch = () =>
    fetch(`${BASE}${path}`, {
      method,
      credentials: "same-origin",
      headers: { "x-nexus-csrf": "1", ...(opts.body !== undefined ? { "content-type": "application/json" } : {}) },
      body: opts.form ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    });

  let res = await doFetch();
  if (res.status === 401 && !opts.noRefresh) {
    const err = await toError(res.clone());
    if (RETRYABLE_AUTH.has(err.code)) {
      await refreshSession();
      res = await doFetch();
    }
  }
  if (!res.ok) {
    if (res.status === 401 && !opts.noRefresh) throw new SessionExpiredError();
    throw await toError(res);
  }
  return res;
}

/** JSON endpoint: the response is validated against the shared contract schema. */
export async function apiRequest<T>(method: string, path: string, schema: z.ZodType<T>, opts: RequestOptions = {}): Promise<T> {
  const res = await execute(method, path, opts);
  const parsed = schema.safeParse(await res.json());
  if (!parsed.success) {
    throw new ApiError(500, "CONTRACT_MISMATCH", "The server returned data in an unexpected format.", res.headers.get("x-request-id") ?? undefined);
  }
  return parsed.data;
}

/** Endpoint without a response body (204). */
export async function apiSend(method: "POST" | "DELETE", path: string, opts: RequestOptions = {}): Promise<void> {
  const res = await execute(method, path, opts);
  await res.body?.cancel();
}

export const api = {
  get: <T>(path: string, schema: z.ZodType<T>) => apiRequest("GET", path, schema),
  post: <T>(path: string, body: unknown, schema: z.ZodType<T>, noRefresh = false) => apiRequest("POST", path, schema, { body, noRefresh }),
  put: <T>(path: string, body: unknown, schema: z.ZodType<T>) => apiRequest("PUT", path, schema, { body }),
  patch: <T>(path: string, body: unknown, schema: z.ZodType<T>) => apiRequest("PATCH", path, schema, { body }),
  send: (method: "POST" | "DELETE", path: string, body?: unknown, noRefresh = false) => apiSend(method, path, { body, noRefresh }),
  upload: <T>(path: string, form: FormData, schema: z.ZodType<T>) => apiRequest("POST", path, schema, { form }),
};

export function querystring(params: Record<string, string | number | undefined | null | string[]>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === "") continue;
    if (Array.isArray(v)) {
      if (v.length) q.set(k, v.join(","));
    } else q.set(k, String(v));
  }
  const s = q.toString();
  return s ? `?${s}` : "";
}
