import crypto from "crypto";

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function generateBookingCode(): string {
  const rand = crypto.randomBytes(4).toString("hex").toUpperCase();
  return `CP-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function generateTranId(): string {
  return `CP${Date.now()}${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
}
