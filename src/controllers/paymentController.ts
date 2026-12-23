import type { Request, Response } from "express";
import mongoose from "mongoose";
import { env } from "../config/env";
import { Booking } from "../models/Booking";
import { Transaction } from "../models/Transaction";
import { User } from "../models/User";
import { notifyAndEmail } from "../services/notification";
import {
  initSslcommerzSession,
  sslcommerzConfigured,
  validateSslcommerzTransaction,
} from "../services/sslcommerz";
import { ApiError, asyncHandler, badRequest, forbidden, notFound } from "../utils/errors";
import { generateTranId } from "../utils/misc";
import { ok } from "../utils/response";

/**
 * Payment is taken ONLY after the event is Completed. There is deliberately
 * NO endpoint anywhere that sets paymentStatus = "Paid" manually — the only
 * path to Paid is a validated SSLCommerz callback below.
 */
export const initPayment = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { bookingId } = req.body;

  const booking = await Booking.findById(bookingId);
  if (!booking) throw notFound("Booking not found");
  if (booking.customerId.toString() !== user._id.toString()) throw forbidden();
  if (booking.bookingStatus !== "Completed") {
    throw badRequest("Payment opens after your event is completed. No advance payment is needed.");
  }
  if (booking.paymentStatus === "Paid") {
    throw badRequest("This booking has already been paid.");
  }
  const paidTx = await Transaction.findOne({ bookingId: booking._id, status: "Paid" });
  if (paidTx) throw badRequest("This booking has already been paid.");

  if (!sslcommerzConfigured()) {
    throw new ApiError(
      503,
      "Online payment is not configured yet. Please contact the caterer to arrange payment."
    );
  }

  const tranId = generateTranId();
  const transaction = await Transaction.create({
    tran_id: tranId,
    bookingId: booking._id,
    customerId: user._id,
    managerId: booking.managerId,
    amount: booking.totalAmount, // amount ALWAYS from DB
    currency: "BDT",
    gateway: "SSLCommerz",
    status: "Pending",
  });
  booking.tran_id = tranId;
  await booking.save();

  let gatewayUrl: string;
  try {
    gatewayUrl = await initSslcommerzSession({
      tranId,
      amount: booking.totalAmount,
      bookingCode: booking.bookingCode,
      packageTitle: booking.packageSnapshot.title,
      customer: {
        name: user.name,
        email: user.email,
        phone: user.phone,
        address: undefined,
      },
    });
  } catch (err) {
    transaction.status = "Failed";
    transaction.gatewayResponse = { error: (err as Error).message };
    await transaction.save();
    throw new ApiError(502, "Could not start the payment session. Please try again.");
  }

  ok(res, { gatewayUrl, tran_id: tranId });
});

function redirectToBooking(res: Response, bookingId: string | null, payment: string) {
  const target = bookingId
    ? `${env.clientUrl}/dashboard/customer/bookings/${bookingId}?payment=${payment}`
    : `${env.clientUrl}/dashboard/customer/bookings?payment=${payment}`;
  res.redirect(302, target);
}

/**
 * Validate with SSLCommerz and mark Paid exactly once.
 * Atomic findOneAndUpdate guards make redirect + IPN double-processing safe:
 * only the first caller flips Transaction/Booking to Paid and notifies.
 */
async function processSuccessfulPayment(body: Record<string, unknown>): Promise<string | null> {
  const tranId = typeof body.tran_id === "string" ? body.tran_id : "";
  const valId = typeof body.val_id === "string" ? body.val_id : "";
  if (!tranId) return null;

  const transaction = await Transaction.findOne({ tran_id: tranId });
  if (!transaction) return null;
  const bookingId = transaction.bookingId.toString();
  if (transaction.status === "Paid") return bookingId; // already processed (IPN/redirect race)

  if (!valId || !sslcommerzConfigured()) return bookingId;
  const validation = await validateSslcommerzTransaction(valId).catch(() => null);
  if (!validation) return bookingId;

  const booking = await Booking.findById(transaction.bookingId);
  if (!booking) return bookingId;

  const amountOk =
    Math.abs(parseFloat(String(validation.amount ?? "0")) - booking.totalAmount) < 0.01;
  const valid =
    (validation.status === "VALID" || validation.status === "VALIDATED") &&
    validation.currency === "BDT" &&
    validation.tran_id === tranId &&
    amountOk;

  if (!valid) {
    await Transaction.findOneAndUpdate(
      { _id: transaction._id, status: { $ne: "Paid" } },
      { status: "Failed", val_id: valId, gatewayResponse: validation }
    );
    return bookingId;
  }

  const updatedTx = await Transaction.findOneAndUpdate(
    { _id: transaction._id, status: { $ne: "Paid" } },
    {
      status: "Paid",
      val_id: valId,
      method: validation.card_type || "SSLCommerz",
      gatewayResponse: validation,
      verifiedAt: new Date(),
    },
    { new: true }
  );
  if (!updatedTx) return bookingId; // another callback won the race

  const updatedBooking = await Booking.findOneAndUpdate(
    { _id: booking._id, paymentStatus: { $ne: "Paid" } },
    { paymentStatus: "Paid", tran_id: tranId },
    { new: true }
  );
  if (!updatedBooking) return bookingId;

  const [customer, manager] = await Promise.all([
    User.findById(booking.customerId).select("name email"),
    User.findById(booking.managerId).select("name email"),
  ]);
  if (customer) {
    notifyAndEmail({
      userId: booking.customerId,
      email: customer.email,
      type: "payment_completed",
      title: "Payment completed",
      message: `Payment of ৳${booking.totalAmount} for booking ${booking.bookingCode} (${booking.packageSnapshot.title}) is complete. Thank you! You can now leave a review.`,
      bookingId: booking._id,
    });
  }
  if (manager) {
    notifyAndEmail({
      userId: booking.managerId,
      email: manager.email,
      type: "payment_completed",
      title: "Payment received",
      message: `You received ৳${booking.totalAmount} for booking ${booking.bookingCode} (${booking.packageSnapshot.title}).`,
      bookingId: booking._id,
    });
  }
  return bookingId;
}

async function markTransactionFailed(body: Record<string, unknown>): Promise<string | null> {
  const tranId = typeof body.tran_id === "string" ? body.tran_id : "";
  if (!tranId) return null;
  const transaction = await Transaction.findOne({ tran_id: tranId });
  if (!transaction) return null;
  if (transaction.status !== "Paid") {
    await Transaction.findOneAndUpdate(
      { _id: transaction._id, status: { $ne: "Paid" } },
      { status: "Failed", gatewayResponse: body }
    );
    // Reflect failure on the booking only if it was never paid.
    await Booking.findOneAndUpdate(
      { _id: transaction.bookingId, paymentStatus: { $ne: "Paid" } },
      { paymentStatus: "Failed" }
    );
  }
  return transaction.bookingId.toString();
}

export const paymentSuccess = asyncHandler(async (req: Request, res: Response) => {
  const bookingId = await processSuccessfulPayment(req.body ?? {});
  // Only claim success in the redirect if the booking is actually Paid now.
  let payment = "failed";
  if (bookingId && mongoose.isValidObjectId(bookingId)) {
    const booking = await Booking.findById(bookingId).select("paymentStatus");
    if (booking?.paymentStatus === "Paid") payment = "success";
  }
  redirectToBooking(res, bookingId, payment);
});

export const paymentFail = asyncHandler(async (req: Request, res: Response) => {
  const bookingId = await markTransactionFailed(req.body ?? {});
  redirectToBooking(res, bookingId, "failed");
});

export const paymentCancel = asyncHandler(async (req: Request, res: Response) => {
  const bookingId = await markTransactionFailed(req.body ?? {});
  redirectToBooking(res, bookingId, "cancelled");
});

export const paymentIpn = asyncHandler(async (req: Request, res: Response) => {
  const body = req.body ?? {};
  const status = typeof body.status === "string" ? body.status : "";
  if (status === "VALID" || status === "VALIDATED") {
    await processSuccessfulPayment(body);
  } else if (status) {
    await markTransactionFailed(body);
  }
  res.status(200).json({ success: true, message: "IPN received" });
});
