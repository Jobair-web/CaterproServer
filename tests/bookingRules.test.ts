import { describe, expect, it } from "vitest";
import {
  allowedManagerTransitions,
  bookingStatusLabel,
  computeTotal,
  isAwaitingPayment,
  isValidTransition,
} from "../src/utils/bookingRules";

describe("booking transitions — manager", () => {
  it("allows Pending -> Confirmed / Rejected", () => {
    expect(isValidTransition("Pending", "Confirmed", "manager")).toBe(true);
    expect(isValidTransition("Pending", "Rejected", "manager")).toBe(true);
  });

  it("allows the preparation chain in order", () => {
    expect(isValidTransition("Confirmed", "Preparation", "manager")).toBe(true);
    expect(isValidTransition("Preparation", "In Progress", "manager")).toBe(true);
    expect(isValidTransition("In Progress", "Completed", "manager")).toBe(true);
  });

  it("rejects skipping steps", () => {
    expect(isValidTransition("Pending", "Preparation", "manager")).toBe(false);
    expect(isValidTransition("Pending", "Completed", "manager")).toBe(false);
    expect(isValidTransition("Confirmed", "In Progress", "manager")).toBe(false);
    expect(isValidTransition("Confirmed", "Completed", "manager")).toBe(false);
  });

  it("rejects going backwards", () => {
    expect(isValidTransition("Confirmed", "Pending", "manager")).toBe(false);
    expect(isValidTransition("In Progress", "Preparation", "manager")).toBe(false);
    expect(isValidTransition("Completed", "In Progress", "manager")).toBe(false);
  });

  it("manager cannot cancel", () => {
    expect(isValidTransition("Pending", "Cancelled", "manager")).toBe(false);
    expect(isValidTransition("Confirmed", "Cancelled", "manager")).toBe(false);
  });

  it("terminal states never leave", () => {
    for (const from of ["Completed", "Rejected", "Cancelled"] as const) {
      expect(allowedManagerTransitions(from)).toEqual([]);
      expect(isValidTransition(from, "Confirmed", "manager")).toBe(false);
    }
  });

  it("same-status is not a transition", () => {
    expect(isValidTransition("Pending", "Pending", "manager")).toBe(false);
  });
});

describe("booking transitions — customer", () => {
  it("customer may cancel only while Pending", () => {
    expect(isValidTransition("Pending", "Cancelled", "customer")).toBe(true);
    expect(isValidTransition("Confirmed", "Cancelled", "customer")).toBe(false);
    expect(isValidTransition("Completed", "Cancelled", "customer")).toBe(false);
  });

  it("customer cannot drive manager transitions", () => {
    expect(isValidTransition("Pending", "Confirmed", "customer")).toBe(false);
    expect(isValidTransition("In Progress", "Completed", "customer")).toBe(false);
  });
});

describe("booking transitions — admin", () => {
  it("admin may cancel non-terminal bookings only", () => {
    expect(isValidTransition("Pending", "Cancelled", "admin")).toBe(true);
    expect(isValidTransition("Confirmed", "Cancelled", "admin")).toBe(true);
    expect(isValidTransition("In Progress", "Cancelled", "admin")).toBe(true);
    expect(isValidTransition("Completed", "Cancelled", "admin")).toBe(false);
    expect(isValidTransition("Cancelled", "Cancelled", "admin")).toBe(false);
  });

  it("admin cannot confirm/complete bookings", () => {
    expect(isValidTransition("Pending", "Confirmed", "admin")).toBe(false);
    expect(isValidTransition("In Progress", "Completed", "admin")).toBe(false);
  });
});

describe("computeTotal", () => {
  it("multiplies price per person by guests", () => {
    expect(computeTotal(1250, 350)).toBe(437500);
    expect(computeTotal(450, 60)).toBe(27000);
  });

  it("rounds to 2 decimals", () => {
    expect(computeTotal(333.333, 3)).toBe(1000);
    expect(computeTotal(99.99, 7)).toBe(699.93);
  });
});

describe("awaiting payment derivation", () => {
  it("Completed + unpaid is Awaiting Payment", () => {
    expect(isAwaitingPayment("Completed", "Pending")).toBe(true);
    expect(isAwaitingPayment("Completed", "Failed")).toBe(true);
    expect(bookingStatusLabel("Completed", "Pending")).toBe("Awaiting Payment");
  });

  it("Completed + Paid is just Completed", () => {
    expect(isAwaitingPayment("Completed", "Paid")).toBe(false);
    expect(bookingStatusLabel("Completed", "Paid")).toBe("Completed");
  });

  it("non-completed bookings are never awaiting payment", () => {
    expect(isAwaitingPayment("Pending", "Pending")).toBe(false);
    expect(isAwaitingPayment("Confirmed", "Pending")).toBe(false);
    expect(bookingStatusLabel("Pending", "Pending")).toBe("Pending");
  });
});
