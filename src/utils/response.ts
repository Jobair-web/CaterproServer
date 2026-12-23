import type { Response } from "express";

/** Consistent success envelope: { success: true, data, ...extra } */
export function ok(res: Response, data: unknown, status = 200, extra?: Record<string, unknown>): void {
  res.status(status).json({ success: true, data, ...(extra ?? {}) });
}
