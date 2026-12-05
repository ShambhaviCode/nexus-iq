/**
 * Domain/application errors. The HTTP layer maps them to RFC 9457 problem responses.
 * Messages must be safe to show to clients: never include secrets, hashes or internal identifiers
 * of resources the caller is not authorised to know about.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationFailedError extends AppError {
  constructor(public readonly errors: { path: string; message: string }[]) {
    super(400, "VALIDATION_FAILED", "Request validation failed");
  }
}
export class UnauthorizedError extends AppError {
  constructor(code = "UNAUTHORIZED", message = "Authentication required") {
    super(401, code, message);
  }
}
export class ForbiddenError extends AppError {
  constructor(code = "FORBIDDEN", message = "You do not have permission to perform this action") {
    super(403, code, message);
  }
}
export class NotFoundError extends AppError {
  constructor(code = "NOT_FOUND", message = "Resource not found") {
    super(404, code, message);
  }
}
export class ConflictError extends AppError {
  constructor(code = "CONFLICT", message = "Resource already exists") {
    super(409, code, message);
  }
}
