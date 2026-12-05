import { type ArgumentsHost, Catch, type ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import * as Sentry from "@sentry/nestjs";
import type { Request, Response } from "express";
import { telemetry } from "../../observability/instrument";
import { type Problem } from "@nexus/shared";
import { AppError, ValidationFailedError } from "./app-error";

const HTTP_CODE_BY_STATUS: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  405: "METHOD_NOT_ALLOWED",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  429: "RATE_LIMITED",
};

/**
 * Converts every thrown value into an RFC 9457 problem document.
 * Unknown errors become a generic 500: stack traces and messages are logged, never returned.
 */
@Catch()
export class ProblemDetailsFilter implements ExceptionFilter {
  private readonly logger = new Logger(ProblemDetailsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request & { id?: string }>();
    const res = ctx.getResponse<Response>();
    const requestId = typeof req.id === "string" ? req.id : undefined;

    const problem = this.toProblem(exception);
    if (requestId) problem.requestId = requestId;

    if (problem.status >= 500) {
      this.logger.error({ err: exception, requestId }, "Unhandled error");
      if (telemetry.sentry) Sentry.captureException(exception, { tags: { requestId: requestId ?? "unknown" } });
    }

    res.status(problem.status).type("application/problem+json").json(problem);
  }

  private toProblem(exception: unknown): Problem {
    if (exception instanceof ValidationFailedError) {
      return { ...base(exception.status, exception.code, exception.message), errors: exception.errors };
    }
    if (exception instanceof AppError) {
      return base(exception.status, exception.code, exception.message);
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = HTTP_CODE_BY_STATUS[status] ?? (status >= 500 ? "INTERNAL_ERROR" : "HTTP_ERROR");
      // Framework messages (e.g. body-parser, throttler, 404 route) are safe; 5xx are replaced.
      const message = status >= 500 ? "Internal server error" : safeMessage(exception);
      return base(status, code, message);
    }
    return base(HttpStatus.INTERNAL_SERVER_ERROR, "INTERNAL_ERROR", "Internal server error");
  }
}

function base(status: number, code: string, title: string): Problem {
  return { type: `https://nexus-iq.dev/problems/${code.toLowerCase().replace(/_/g, "-")}`, title, status, code };
}

function safeMessage(e: HttpException): string {
  if (e.getStatus() === 429) return "Too many requests";
  const r = e.getResponse();
  if (typeof r === "string") return r;
  if (r && typeof r === "object" && "message" in r && typeof r.message === "string") return r.message;
  return e.message;
}
