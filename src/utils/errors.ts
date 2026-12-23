import type { NextFunction, Request, RequestHandler, Response } from "express";

export class ApiError extends Error {
  status: number;
  errors?: unknown;
  constructor(status: number, message: string, errors?: unknown) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

export const badRequest = (m: string) => new ApiError(400, m);
export const unauthorized = (m = "Authentication required") => new ApiError(401, m);
export const forbidden = (m = "You do not have permission to do this") => new ApiError(403, m);
export const notFound = (m = "Resource not found") => new ApiError(404, m);

/** Wrap async route handlers so rejections reach the central error handler. */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
