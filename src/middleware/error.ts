import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/errors";

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      success: false,
      message: err.message,
      ...(err.errors !== undefined ? { errors: err.errors } : {}),
    });
  }

  const e = err as { name?: string; code?: number; message?: string };

  if (e?.name === "ValidationError") {
    return res.status(400).json({ success: false, message: e.message || "Validation failed" });
  }
  if (e?.name === "CastError") {
    return res.status(400).json({ success: false, message: "Invalid id format" });
  }
  if (e?.code === 11000) {
    return res.status(409).json({ success: false, message: "A record with this value already exists" });
  }
  if (e?.name === "SyntaxError") {
    return res.status(400).json({ success: false, message: "Malformed JSON body" });
  }

  console.error("[error]", err);
  return res.status(500).json({ success: false, message: "Something went wrong on the server" });
}
