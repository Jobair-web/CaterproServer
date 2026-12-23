import { Booking, serializeBooking } from "../models/Booking";
import { Transaction } from "../models/Transaction";
import { oid } from "../services/stats";
import { asyncHandler } from "../utils/errors";
import { ok } from "../utils/response";

export const customerStats = asyncHandler(async (req, res) => {
  const customerId = oid(req.user!._id);

  const [agg] = await Booking.aggregate([
    { $match: { customerId } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        pending: { $sum: { $cond: [{ $eq: ["$bookingStatus", "Pending"] }, 1, 0] } },
        confirmed: {
          $sum: {
            $cond: [
              { $in: ["$bookingStatus", ["Confirmed", "Preparation", "In Progress"]] },
              1,
              0,
            ],
          },
        },
        completed: { $sum: { $cond: [{ $eq: ["$bookingStatus", "Completed"] }, 1, 0] } },
        awaitingPayment: {
          $sum: {
            $cond: [
              {
                $and: [
                  { $eq: ["$bookingStatus", "Completed"] },
                  { $ne: ["$paymentStatus", "Paid"] },
                ],
              },
              1,
              0,
            ],
          },
        },
        totalPaid: {
          $sum: { $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0] },
        },
      },
    },
  ]);

  const recent = await Booking.find({ customerId })
    .sort({ createdAt: -1 })
    .limit(5)
    .populate("managerId", "name businessProfile")
    .lean();

  ok(res, {
    total: agg?.total ?? 0,
    pending: agg?.pending ?? 0,
    confirmed: agg?.confirmed ?? 0,
    completed: agg?.completed ?? 0,
    awaitingPayment: agg?.awaitingPayment ?? 0,
    totalPaid: agg?.totalPaid ?? 0,
    recentBookings: recent.map((b) => serializeBooking(b)),
  });
});

export const customerPayments = asyncHandler(async (req, res) => {
  const transactions = await Transaction.find({ customerId: req.user!._id })
    .sort({ createdAt: -1 })
    .populate("bookingId", "bookingCode packageSnapshot.title eventDate")
    .lean();
  ok(res, transactions);
});
