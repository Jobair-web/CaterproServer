import mongoose from "mongoose";
import { Booking } from "../models/Booking";
import { Transaction } from "../models/Transaction";

export interface MonthlyRevenuePoint {
  year: number;
  month: number; // 1-12
  label: string; // e.g. "Jan 2026"
  revenue: number;
  transactions: number;
}

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Monthly revenue from Paid transactions via aggregation, zero-filled for
 * the last `months` calendar months (oldest first) so charts render cleanly.
 */
export async function monthlyRevenue(
  match: Record<string, unknown>,
  months = 6
): Promise<MonthlyRevenuePoint[]> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

  const rows = await Transaction.aggregate([
    { $match: { ...match, status: "Paid", createdAt: { $gte: from } } },
    {
      $group: {
        _id: { year: { $year: "$createdAt" }, month: { $month: "$createdAt" } },
        revenue: { $sum: "$amount" },
        transactions: { $sum: 1 },
      },
    },
  ]);
  const byKey = new Map(rows.map((r) => [`${r._id.year}-${r._id.month}`, r]));

  const points: MonthlyRevenuePoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const row = byKey.get(`${d.getFullYear()}-${d.getMonth() + 1}`);
    points.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      label: `${MONTH_LABELS[d.getMonth()]} ${d.getFullYear()}`,
      revenue: row?.revenue ?? 0,
      transactions: row?.transactions ?? 0,
    });
  }
  return points;
}

export async function statusDistribution(match: Record<string, unknown>) {
  const rows = await Booking.aggregate([
    { $match: match },
    { $group: { _id: "$bookingStatus", count: { $sum: 1 } } },
  ]);
  return rows.map((r) => ({ status: r._id as string, count: r.count as number }));
}

export async function popularPackages(match: Record<string, unknown>, limit = 5) {
  return Booking.aggregate([
    { $match: match },
    {
      $group: {
        _id: "$packageId",
        title: { $first: "$packageSnapshot.title" },
        bookings: { $sum: 1 },
        revenue: {
          $sum: { $cond: [{ $eq: ["$paymentStatus", "Paid"] }, "$totalAmount", 0] },
        },
      },
    },
    { $sort: { bookings: -1 } },
    { $limit: limit },
    { $project: { _id: 0, packageId: "$_id", title: 1, bookings: 1, revenue: 1 } },
  ]);
}

export const oid = (id: string | mongoose.Types.ObjectId) =>
  new mongoose.Types.ObjectId(id.toString());
