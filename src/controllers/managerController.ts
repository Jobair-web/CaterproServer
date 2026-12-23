import type { Request } from "express";
import mongoose from "mongoose";
import { Booking, serializeBooking } from "../models/Booking";
import { Category } from "../models/Category";
import { Package } from "../models/Package";
import { Transaction } from "../models/Transaction";
import { deletePackage } from "../services/packageService";
import { monthlyRevenue, oid, popularPackages, statusDistribution } from "../services/stats";
import { asyncHandler, badRequest, forbidden, notFound } from "../utils/errors";
import { ok } from "../utils/response";

export const managerStats = asyncHandler(async (req, res) => {
  const managerId = oid(req.user!._id);

  const [packageAgg, bookingAgg, revenueAgg, monthly, distribution, popular] =
    await Promise.all([
      Package.aggregate([
        { $match: { managerId } },
        {
          $group: {
            _id: null,
            totalPackages: { $sum: 1 },
            published: { $sum: { $cond: ["$isPublished", 1, 0] } },
            archived: { $sum: { $cond: ["$isArchived", 1, 0] } },
          },
        },
      ]),
      Booking.aggregate([
        { $match: { managerId } },
        {
          $group: {
            _id: null,
            totalRequests: { $sum: 1 },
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
            completedAwaitingPayment: {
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
          },
        },
      ]),
      Transaction.aggregate([
        { $match: { managerId, status: "Paid" } },
        {
          $group: {
            _id: null,
            totalRevenueReceived: { $sum: "$amount" },
            successfulTransactions: { $sum: 1 },
          },
        },
      ]),
      monthlyRevenue({ managerId }, 6),
      statusDistribution({ managerId }),
      popularPackages({ managerId }),
    ]);

  ok(res, {
    totalPackages: packageAgg[0]?.totalPackages ?? 0,
    publishedPackages: packageAgg[0]?.published ?? 0,
    archivedPackages: packageAgg[0]?.archived ?? 0,
    totalRequests: bookingAgg[0]?.totalRequests ?? 0,
    pending: bookingAgg[0]?.pending ?? 0,
    confirmed: bookingAgg[0]?.confirmed ?? 0,
    completed: bookingAgg[0]?.completed ?? 0,
    completedAwaitingPayment: bookingAgg[0]?.completedAwaitingPayment ?? 0,
    totalRevenueReceived: revenueAgg[0]?.totalRevenueReceived ?? 0,
    successfulTransactions: revenueAgg[0]?.successfulTransactions ?? 0,
    monthlyRevenue: monthly,
    statusDistribution: distribution,
    popularPackages: popular,
    bookingsPerManager: [
      { managerId: req.user!._id.toString(), bookings: bookingAgg[0]?.totalRequests ?? 0 },
    ],
  });
});

export const listOwnPackages = asyncHandler(async (req, res) => {
  const packages = await Package.find({ managerId: req.user!._id })
    .populate("categoryId", "name slug")
    .sort({ createdAt: -1 })
    .lean();
  ok(res, packages);
});

async function assertCategoryExists(categoryId: string) {
  const cat = await Category.findById(categoryId).select("_id");
  if (!cat) throw badRequest("Selected category does not exist.");
}

export const createPackage = asyncHandler(async (req, res) => {
  await assertCategoryExists(req.body.categoryId);
  const pkg = await Package.create({
    ...req.body,
    managerId: req.user!._id, // ownership always from the authenticated user
    isArchived: false,
  });
  ok(res, pkg, 201);
});

async function loadOwnPackage(req: Request) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Package not found");
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw notFound("Package not found");
  if (pkg.managerId.toString() !== String(req.user!._id)) throw forbidden();
  return pkg;
}

export const updateOwnPackage = asyncHandler(async (req, res) => {
  const pkg = await loadOwnPackage(req);
  if (req.body.categoryId) await assertCategoryExists(req.body.categoryId);
  Object.assign(pkg, req.body);
  await pkg.save();
  ok(res, pkg);
});

export const deleteOwnPackage = asyncHandler(async (req, res) => {
  const pkg = await loadOwnPackage(req);
  const result = await deletePackage(pkg);
  ok(res, {
    result,
    message:
      result === "archived"
        ? "Package has existing bookings, so it was archived instead of deleted."
        : "Package deleted.",
  });
});

export const managerBookings = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = { managerId: req.user!._id };
  const status = (req.query.status || req.query.bookingStatus) as string | undefined;
  if (status) filter.bookingStatus = status;
  if (typeof req.query.paymentStatus === "string")
    filter.paymentStatus = req.query.paymentStatus;

  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate("customerId", "name email phone image")
    .populate("packageId", "title images")
    .lean();
  ok(res, bookings.map((b) => serializeBooking(b)));
});

export const managerEvents = asyncHandler(async (req, res) => {
  const events = await Booking.find({
    managerId: req.user!._id,
    bookingStatus: { $in: ["Confirmed", "Preparation", "In Progress", "Completed"] },
  })
    .sort({ eventDate: 1 })
    .populate("customerId", "name email phone")
    .lean();
  ok(res, events.map((b) => serializeBooking(b)));
});

export const managerPayments = asyncHandler(async (req, res) => {
  const managerId = oid(req.user!._id);
  const [transactions, totals, awaiting] = await Promise.all([
    Transaction.find({ managerId })
      .sort({ createdAt: -1 })
      .populate("bookingId", "bookingCode packageSnapshot.title eventDate")
      .populate("customerId", "name email")
      .lean(),
    Transaction.aggregate([
      { $match: { managerId } },
      {
        $group: {
          _id: null,
          totalReceived: {
            $sum: { $cond: [{ $eq: ["$status", "Paid"] }, "$amount", 0] },
          },
          totalPending: {
            $sum: { $cond: [{ $eq: ["$status", "Pending"] }, "$amount", 0] },
          },
          successfulTransactions: {
            $sum: { $cond: [{ $eq: ["$status", "Paid"] }, 1, 0] },
          },
        },
      },
    ]),
    Booking.find({
      managerId,
      bookingStatus: "Completed",
      paymentStatus: { $ne: "Paid" },
    })
      .sort({ eventDate: -1 })
      .populate("customerId", "name email phone")
      .lean(),
  ]);

  ok(res, {
    transactions,
    totalReceived: totals[0]?.totalReceived ?? 0,
    totalPending: totals[0]?.totalPending ?? 0,
    successfulTransactions: totals[0]?.successfulTransactions ?? 0,
    awaitingPayment: awaiting.map((b) => serializeBooking(b)),
  });
});
