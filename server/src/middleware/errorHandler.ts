import type { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/AppError";
import { sendError } from "../utils/apiResponse";
import { env } from "../config/env";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(
    res,
    `Route ${req.method} ${req.originalUrl} not found`,
    404,
    "ROUTE_NOT_FOUND"
  );
}

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
) {
  void next;

  if (err instanceof AppError) {
    return sendError(res, err.message, err.statusCode, err.code, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    }));
    return sendError(res, "Validation failed", 400, "VALIDATION_ERROR", details);
  }

  // Handle mysql2 driver error codes
  if (err && typeof err === "object" && "code" in err) {
    const dbErr = err as { code?: string; sqlMessage?: string };
    if (dbErr.code === "ER_DUP_ENTRY") {
      return sendError(
        res,
        "A record with this unique value already exists",
        409,
        "UNIQUE_CONSTRAINT"
      );
    }
    if (
      dbErr.code === "ER_NO_REFERENCED_ROW_2" ||
      dbErr.code === "ER_ROW_IS_REFERENCED_2"
    ) {
      return sendError(
        res,
        "Referenced record does not exist or is in use",
        400,
        "FOREIGN_KEY_CONSTRAINT"
      );
    }
    if (dbErr.code === "ER_BAD_NULL_ERROR") {
      return sendError(res, "Required database field is missing", 400, "BAD_REQUEST");
    }
    if (dbErr.code === "ECONNREFUSED" || dbErr.code === "ER_ACCESS_DENIED_ERROR") {
      return sendError(
        res,
        env.isDev
          ? `Database connection error: ${dbErr.sqlMessage || dbErr.code}`
          : "Database service unavailable",
        503,
        "DB_CONNECTION_ERROR"
      );
    }
  }

  if (err instanceof SyntaxError && "body" in err) {
    return sendError(res, "Invalid JSON payload", 400, "INVALID_JSON");
  }

  const message =
    err instanceof Error ? err.message : "An unexpected error occurred";
  console.error("[ErrorHandler]", err);

  return sendError(
    res,
    env.isDev ? message : "Internal server error",
    500,
    "INTERNAL_ERROR"
  );
}
