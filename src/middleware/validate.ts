import type { NextFunction, Request, Response } from "express";
import type { ZodSchema } from "zod";
import { ApiError } from "../utils/errors";

/**
 * Validate req.body (or req.query) against a Zod schema. Parsed output
 * replaces the raw input, so unknown/privileged fields (price, total,
 * status, role, ...) are stripped before controllers ever see them.
 */
export function validate(schema: ZodSchema, source: "body" | "query" = "body") {
  return (req: Request, _res: Response, next: NextFunction) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const errors = result.error.issues.map((i) => ({
        field: i.path.join("."),
        message: i.message,
      }));
      return next(new ApiError(400, errors[0]?.message || "Validation failed", errors));
    }
    if (source === "body") req.body = result.data;
    else req.query = result.data as typeof req.query;
    next();
  };
}
