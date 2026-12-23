/**
 * Pure booking domain rules — no DB access, unit-tested in tests/.
 */

export const BOOKING_STATUSES = [
  "Pending",
  "Confirmed",
  "Preparation",
  "In Progress",
  "Completed",
  "Rejected",
  "Cancelled",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const PAYMENT_STATUSES = ["Pending", "Paid", "Failed", "Refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export type Role = "customer" | "manager" | "admin";

/**
 * Strict transition table. Who may perform each transition:
 * - Pending -> Confirmed / Rejected : owning manager only
 * - Pending -> Cancelled            : owning customer only (admin may also cancel)
 * - Confirmed -> Preparation -> In Progress -> Completed : owning manager only
 * - any non-terminal -> Cancelled   : admin (fraud/abuse handling)
 * No skipping, no going backwards, terminal states never leave.
 */
const MANAGER_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  Pending: ["Confirmed", "Rejected"],
  Confirmed: ["Preparation"],
  Preparation: ["In Progress"],
  "In Progress": ["Completed"],
  Completed: [],
  Rejected: [],
  Cancelled: [],
};

const CUSTOMER_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  Pending: ["Cancelled"],
  Confirmed: [],
  Preparation: [],
  "In Progress": [],
  Completed: [],
  Rejected: [],
  Cancelled: [],
};

const TERMINAL: BookingStatus[] = ["Completed", "Rejected", "Cancelled"];

export function isValidTransition(
  from: BookingStatus,
  to: BookingStatus,
  actorRole: Role
): boolean {
  if (from === to) return false;
  if (actorRole === "admin") {
    // Admin may cancel any non-terminal booking; nothing else.
    return to === "Cancelled" && !TERMINAL.includes(from);
  }
  const table = actorRole === "manager" ? MANAGER_TRANSITIONS : CUSTOMER_TRANSITIONS;
  return table[from].includes(to);
}

/** Next statuses a manager may move to (for UI hints / error messages). */
export function allowedManagerTransitions(from: BookingStatus): BookingStatus[] {
  return [...MANAGER_TRANSITIONS[from]];
}

/** Total is ALWAYS computed server-side from the DB price. */
export function computeTotal(pricePerPerson: number, guestCount: number): number {
  return Math.round(pricePerPerson * guestCount * 100) / 100;
}

/** Completed but not yet paid => customer still owes payment. */
export function isAwaitingPayment(
  bookingStatus: BookingStatus,
  paymentStatus: PaymentStatus
): boolean {
  return bookingStatus === "Completed" && paymentStatus !== "Paid";
}

export function bookingStatusLabel(
  bookingStatus: BookingStatus,
  paymentStatus: PaymentStatus
): string {
  return isAwaitingPayment(bookingStatus, paymentStatus)
    ? "Awaiting Payment"
    : bookingStatus;
}
