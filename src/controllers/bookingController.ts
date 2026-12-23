import mongoose from "mongoose";
import { Booking, serializeBooking, type IBooking } from "../models/Booking";
import { Package } from "../models/Package";
import { User } from "../models/User";
import { notifyAndEmail } from "../services/notification";
import {
  allowedManagerTransitions,
  computeTotal,
  isValidTransition,
  type BookingStatus,
} from "../utils/bookingRules";
import { asyncHandler, badRequest, forbidden, notFound } from "../utils/errors";
import { generateBookingCode } from "../utils/misc";
import { ok } from "../utils/response";

async function loadBooking(id: string): Promise<IBooking> {
  if (!mongoose.isValidObjectId(id)) throw notFound("Booking not found");
  const booking = await Booking.findById(id);
  if (!booking) throw notFound("Booking not found");
  return booking;
}

function idOf(value: unknown): string {
  if (value && typeof value === "object" && "_id" in value) {
    return String((value as { _id: unknown })._id);
  }
  return String(value);
}

function assertCanView(booking: IBooking, userId: string, role: string) {
  const isCustomer = idOf(booking.customerId) === userId;
  const isManager = idOf(booking.managerId) === userId;
  if (!isCustomer && !isManager && role !== "admin") throw forbidden();
}

export const createBooking = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { packageId, eventType, eventDate, location, guestCount, specialInstructions } =
    req.body;

  const pkg = await Package.findById(packageId);
  if (!pkg || pkg.isArchived || !pkg.isPublished || !pkg.isAvailable) {
    throw badRequest("This package is not available for booking.");
  }
  const date = new Date(eventDate);
  if (date.getTime() <= Date.now()) {
    throw badRequest("Event date must be in the future.");
  }
  if (!Number.isInteger(guestCount) || guestCount < pkg.minGuests) {
    throw badRequest(
      `Guest count must be a whole number of at least ${pkg.minGuests} for this package.`
    );
  }

  // Total ALWAYS from DB price — client-supplied prices are stripped by Zod.
  const totalAmount = computeTotal(pkg.pricePerPerson, guestCount);

  const booking = await Booking.create({
    bookingCode: generateBookingCode(),
    customerId: user._id,
    managerId: pkg.managerId,
    packageId: pkg._id,
    packageSnapshot: {
      title: pkg.title,
      pricePerPerson: pkg.pricePerPerson,
      menuItems: pkg.menuItems,
    },
    eventType,
    eventDate: date,
    location,
    guestCount,
    specialInstructions,
    totalAmount,
    bookingStatus: "Pending",
    paymentStatus: "Pending",
  });

  const manager = await User.findById(pkg.managerId).select("name email");
  if (manager) {
    notifyAndEmail({
      userId: manager._id,
      email: manager.email,
      type: "booking_submitted",
      title: "New booking request",
      message: `${user.name} requested "${pkg.title}" for ${guestCount} guests on ${date.toDateString()} (Booking ${booking.bookingCode}, total ৳${totalAmount}).`,
      bookingId: booking._id,
    });
  }
  notifyAndEmail({
    userId: user._id,
    email: user.email,
    type: "booking_submitted",
    title: "Booking request submitted",
    message: `Your booking ${booking.bookingCode} for "${pkg.title}" (${guestCount} guests, total ৳${totalAmount}) has been submitted. Payment is due only after the event is completed.`,
    bookingId: booking._id,
  });

  ok(res, serializeBooking(booking), 201);
});

export const myBookings = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { customerId: req.user!._id };
  if (typeof req.query.status === "string") filter.bookingStatus = req.query.status;
  if (typeof req.query.bookingStatus === "string")
    filter.bookingStatus = req.query.bookingStatus;
  if (typeof req.query.paymentStatus === "string")
    filter.paymentStatus = req.query.paymentStatus;

  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate("managerId", "name email image businessProfile")
    .populate("packageId", "title images")
    .lean();
  ok(res, bookings.map((b) => serializeBooking(b)));
});

export const getBooking = asyncHandler(async (req, res) => {
  const booking = await Booking.findById(
    mongoose.isValidObjectId(req.params.id) ? req.params.id : null
  )
    .populate("customerId", "name email phone image")
    .populate("managerId", "name email phone image businessProfile")
    .populate("packageId", "title images pricePerPerson minGuests");
  if (!booking) throw notFound("Booking not found");
  assertCanView(
    booking,
    req.user!._id.toString(),
    req.user!.role
  );
  ok(res, serializeBooking(booking));
});

export const cancelBooking = asyncHandler(async (req, res) => {
  const user = req.user!;
  const booking = await loadBooking(req.params.id);
  if (booking.customerId.toString() !== user._id.toString()) throw forbidden();
  if (!isValidTransition(booking.bookingStatus, "Cancelled", "customer")) {
    throw badRequest(
      `Only a Pending booking can be cancelled (current status: ${booking.bookingStatus}).`
    );
  }
  booking.bookingStatus = "Cancelled";
  await booking.save();

  const manager = await User.findById(booking.managerId).select("email");
  if (manager) {
    notifyAndEmail({
      userId: booking.managerId,
      email: manager.email,
      type: "booking_cancelled",
      title: "Booking cancelled",
      message: `Booking ${booking.bookingCode} (${booking.packageSnapshot.title}) was cancelled by the customer.`,
      bookingId: booking._id,
    });
  }
  ok(res, serializeBooking(booking));
});

export const updateBookingStatus = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { status } = req.body as { status: BookingStatus };
  const booking = await loadBooking(req.params.id);
  if (booking.managerId.toString() !== user._id.toString()) throw forbidden();
  if (!isValidTransition(booking.bookingStatus, status, "manager")) {
    const allowed = allowedManagerTransitions(booking.bookingStatus);
    throw badRequest(
      allowed.length
        ? `Cannot move from ${booking.bookingStatus} to ${status}. Allowed next: ${allowed.join(", ")}.`
        : `Booking is ${booking.bookingStatus} and cannot change status.`
    );
  }
  booking.bookingStatus = status;
  await booking.save();

  const customer = await User.findById(booking.customerId).select("email");
  const messages: Partial<Record<BookingStatus, string>> = {
    Confirmed: `Your booking ${booking.bookingCode} for "${booking.packageSnapshot.title}" has been confirmed.`,
    Rejected: `Unfortunately your booking ${booking.bookingCode} for "${booking.packageSnapshot.title}" was declined by the caterer.`,
    Preparation: `Good news — preparation has started for your booking ${booking.bookingCode}.`,
    "In Progress": `Your event for booking ${booking.bookingCode} is now in progress. Enjoy!`,
    Completed: `Your event (booking ${booking.bookingCode}) is completed. Please complete payment of ৳${booking.totalAmount} from your dashboard.`,
  };
  if (customer) {
    notifyAndEmail({
      userId: booking.customerId,
      email: customer.email,
      type: "booking_status",
      title: `Booking ${status}`,
      message: messages[status] ?? `Booking ${booking.bookingCode} is now ${status}.`,
      bookingId: booking._id,
    });
  }
  ok(res, serializeBooking(booking));
});

export const reviewBooking = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { rating, comment } = req.body;
  const booking = await loadBooking(req.params.id);
  if (booking.customerId.toString() !== user._id.toString()) throw forbidden();
  if (booking.paymentStatus !== "Paid") {
    throw badRequest("You can review after payment is completed.");
  }
  if (booking.review?.rating) {
    throw badRequest("You have already reviewed this booking.");
  }
  booking.review = { rating, comment, createdAt: new Date() };
  await booking.save();
  ok(res, serializeBooking(booking));
});

export const reportBooking = asyncHandler(async (req, res) => {
  const user = req.user!;
  const booking = await loadBooking(req.params.id);
  assertCanView(booking, user._id.toString(), user.role);
  booking.reportedIssue = req.body.issue;
  await booking.save();
  ok(res, serializeBooking(booking));
});
