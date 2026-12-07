import { ZodError } from "zod";
import type { Context } from "hono";
import type { AppEnvironment } from "./bindings.js";

export type ErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "PAYLOAD_TOO_LARGE"
  | "INTERNAL";

const errorStatuses: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 413 | 429 | 500> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get status(): (typeof errorStatuses)[ErrorCode] {
    return errorStatuses[this.code];
  }
}

export function errorResponse(
  context: Context<AppEnvironment>,
  code: ErrorCode,
  message: string,
  details?: unknown,
) {
  return context.json(
    {
      code,
      message,
      ...(details === undefined ? {} : { details }),
      requestId: context.get("requestId"),
    },
    errorStatuses[code],
  );
}

export function handleApiError(error: Error, context: Context<AppEnvironment>) {
  if (error instanceof ZodError) {
    return errorResponse(context, "VALIDATION_ERROR", "Request validation failed", {
      issues: error.issues.map(({ code, path, message }) => ({ code, path, message })),
    });
  }

  if (error instanceof ApiError) {
    return errorResponse(context, error.code, error.message, error.details);
  }

  return errorResponse(context, "INTERNAL", "An unexpected error occurred");
}
