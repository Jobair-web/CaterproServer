import mongoose from "mongoose";
import { env } from "../config/env";
import { Booking, serializeBooking } from "../models/Booking";
import { Category } from "../models/Category";
import { Package } from "../models/Package";
import { Transaction } from "../models/Transaction";
import { User, serializeUser } from "../models/User";
import { notifyAndEmail } from "../services/notification";
import { deletePackage } from "../services/packageService";
import { monthlyRevenue, statusDistribution } from "../services/stats";
import { ApiError, asyncHandler, badRequest, notFound } from "../utils/errors";
import { escapeRegex } from "../utils/packageQuery";
import { slugify } from "../utils/misc";
import { ok } from "../utils/response";

export const adminStats = asyncHandler(async (_req, res) => {
  const [userAgg, packageCount, bookingAgg, revenueAgg, txAgg, monthly, distribution] =
    await Promise.all([
      User.aggregate([
        {
          $group: {
            _id: null,
            totalCustomers: { $sum: { $cond: [{ $eq: ["$role", "customer"] }, 1, 0] } },
            totalManagers: { $sum: { $cond: [{ $eq: ["$role", "manager"] }, 1, 0] } },
            totalAdmins: { $sum: { $cond: [{ $eq: ["$role", "admin"] }, 1, 0] } },
            totalUsers: { $sum: 1 },
          },
        },
      ]),
      Package.countDocuments({}),
      Booking.aggregate([
        {
          $group: {
            _id: null,
            totalBookings: { $sum: 1 },
            completedEvents: {
              $sum: { $cond: [{ $eq: ["$bookingStatus", "Completed"] }, 1, 0] },
            },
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
            flagged: { $sum: { $cond: ["$flagged", 1, 0] } },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: { status: "Paid" } },
        { $group: { _id: null, revenueReceived: { $sum: "$amount" }, count: { $sum: 1 } } },
      ]),
      Transaction.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      monthlyRevenue({}, 6),
      statusDistribution({}),
    ]);

  ok(res, {
    totalCustomers: userAgg[0]?.totalCustomers ?? 0,
    totalManagers: userAgg[0]?.totalManagers ?? 0,
    totalAdmins: userAgg[0]?.totalAdmins ?? 0,
    totalUsers: userAgg[0]?.totalUsers ?? 0,
    totalPackages: packageCount,
    totalBookings: bookingAgg[0]?.totalBookings ?? 0,
    completedEvents: bookingAgg[0]?.completedEvents ?? 0,
    completedAwaitingPayment: bookingAgg[0]?.completedAwaitingPayment ?? 0,
    flaggedBookings: bookingAgg[0]?.flagged ?? 0,
    revenueReceived: revenueAgg[0]?.revenueReceived ?? 0,
    successfulTransactions: revenueAgg[0]?.count ?? 0,
    monthlyRevenue: monthly,
    statusBreakdown: distribution,
    transactionCounts: txAgg.map((t) => ({ status: t._id, count: t.count })),
  });
});

/** Managers with package/booking counts (aggregation lookups). */
export const listManagers = asyncHandler(async (_req, res) => {
  const managers = await User.aggregate([
    { $match: { role: "manager" } },
    {
      $lookup: {
        from: "packages",
        localField: "_id",
        foreignField: "managerId",
        as: "packages",
      },
    },
    {
      $lookup: {
        from: "bookings",
        localField: "_id",
        foreignField: "managerId",
        as: "bookings",
      },
    },
    {
      $project: {
        name: 1,
        email: 1,
        image: 1,
        phone: 1,
        role: 1,
        isActive: 1,
        businessProfile: 1,
        createdAt: 1,
        packageCount: { $size: "$packages" },
        bookingCount: { $size: "$bookings" },
        completedCount: {
          $size: {
            $filter: {
              input: "$bookings",
              cond: { $eq: ["$$this.bookingStatus", "Completed"] },
            },
          },
        },
      },
    },
    { $sort: { createdAt: -1 } },
  ]);
  ok(res, managers);
});

/**
 * Create a login-able manager: register through BetterAuth's sign-up API on
 * the client, then set role/businessProfile in the DB. If the email already
 * exists, the existing user is promoted to manager instead.
 */
export const createManager = asyncHandler(async (req, res) => {
  const { name, email, password, businessProfile } = req.body;
  const normalizedEmail = email.toLowerCase();

  let user = await User.findOne({ email: normalizedEmail });
  if (!user) {
    let signUpRes: Response;
    try {
      signUpRes = await fetch(`${env.clientUrl}/api/auth/sign-up/email`, {
        method: "POST",
        // BetterAuth validates the Origin header (CSRF protection); without
        // it this server-side sign-up returns 403 (same fix as in seed.ts).
        headers: { "Content-Type": "application/json", Origin: env.clientUrl },
        body: JSON.stringify({ name, email: normalizedEmail, password }),
      });
    } catch {
      throw new ApiError(
        502,
        "Could not reach the auth service on the client app. Make sure the client is running, then try again."
      );
    }
    if (!signUpRes.ok) {
      const detail = await signUpRes.text().catch(() => "");
      // User may have been created concurrently / already exist in auth.
      user = await User.findOne({ email: normalizedEmail });
      if (!user) {
        throw new ApiError(
          400,
          `Could not create manager account (${signUpRes.status}). ${detail.slice(0, 200)}`
        );
      }
    } else {
      user = await User.findOne({ email: normalizedEmail });
      if (!user) {
        throw new ApiError(502, "Account was created but could not be loaded. Please refresh.");
      }
    }
  }

  user.role = "manager";
  user.isActive = true;
  if (name) user.name = name;
  if (businessProfile) {
    user.businessProfile = { ...(user.businessProfile ?? {}), ...businessProfile };
  }
  await user.save();
  ok(res, serializeUser(user), 201);
});

export const getManager = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Manager not found");
  const manager = await User.findOne({ _id: req.params.id, role: "manager" });
  if (!manager) throw notFound("Manager not found");
  const [packages, bookings] = await Promise.all([
    Package.find({ managerId: manager._id }).populate("categoryId", "name slug").lean(),
    Booking.find({ managerId: manager._id })
      .sort({ createdAt: -1 })
      .populate("customerId", "name email")
      .lean(),
  ]);
  ok(res, {
    manager: serializeUser(manager),
    packages,
    bookings: bookings.map((b) => serializeBooking(b)),
  });
});

export const listCustomers = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  // Default to customers; ?role=manager|admin|all widens the list.
  const role = typeof req.query.role === "string" ? req.query.role : "customer";
  if (role !== "all") filter.role = role;
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    const rx = new RegExp(escapeRegex(req.query.q.trim()), "i");
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const users = await User.find(filter).sort({ createdAt: -1 }).limit(200);
  ok(res, users.map(serializeUser));
});

export const updateUser = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("User not found");
  if (req.params.id === req.user!._id.toString() && req.body.isActive === false) {
    throw badRequest("You cannot deactivate your own account.");
  }
  const user = await User.findById(req.params.id);
  if (!user) throw notFound("User not found");
  if (req.body.role !== undefined) user.role = req.body.role;
  if (req.body.isActive !== undefined) user.isActive = req.body.isActive;
  await user.save();
  ok(res, serializeUser(user));
});

export const listAllPackages = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.q === "string" && req.query.q.trim()) {
    const rx = new RegExp(escapeRegex(req.query.q.trim()), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (typeof req.query.category === "string" && req.query.category) {
    if (mongoose.isValidObjectId(req.query.category)) {
      filter.categoryId = req.query.category;
    } else {
      const cat = await Category.findOne({ slug: req.query.category.toLowerCase() });
      filter.categoryId = cat?._id ?? new mongoose.Types.ObjectId();
    }
  }
  const visibility = req.query.visibility as string | undefined;
  if (visibility === "published") filter.isPublished = true;
  else if (visibility === "draft") filter.isPublished = false;
  else if (visibility === "archived") filter.isArchived = true;
  else if (visibility === "available") filter.isAvailable = true;
  else if (visibility === "unavailable") filter.isAvailable = false;

  const packages = await Package.find(filter)
    .populate("categoryId", "name slug")
    .populate("managerId", "name email businessProfile")
    .sort({ createdAt: -1 })
    .lean();
  ok(res, packages);
});

export const updateAnyPackage = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Package not found");
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw notFound("Package not found");
  if (req.body.categoryId) {
    const cat = await Category.findById(req.body.categoryId).select("_id");
    if (!cat) throw badRequest("Selected category does not exist.");
  }
  Object.assign(pkg, req.body);
  await pkg.save();
  ok(res, pkg);
});

export const deleteAnyPackage = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Package not found");
  const pkg = await Package.findById(req.params.id);
  if (!pkg) throw notFound("Package not found");
  const result = await deletePackage(pkg);
  ok(res, {
    result,
    message:
      result === "archived"
        ? "Package has existing bookings, so it was archived instead of deleted."
        : "Package deleted.",
  });
});

// ---- Categories CRUD ----
export const createCategory = asyncHandler(async (req, res) => {
  const slug = slugify(req.body.slug || req.body.name);
  const existing = await Category.findOne({ slug });
  if (existing) throw badRequest(`A category with slug "${slug}" already exists.`);
  const category = await Category.create({ ...req.body, slug });
  ok(res, category, 201);
});

export const updateCategory = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Category not found");
  const category = await Category.findById(req.params.id);
  if (!category) throw notFound("Category not found");
  const updates = { ...req.body };
  if (updates.name && !updates.slug) updates.slug = slugify(updates.name);
  if (updates.slug) {
    updates.slug = slugify(updates.slug);
    const clash = await Category.findOne({ slug: updates.slug, _id: { $ne: category._id } });
    if (clash) throw badRequest(`A category with slug "${updates.slug}" already exists.`);
  }
  Object.assign(category, updates);
  await category.save();
  ok(res, category);
});

export const deleteCategory = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Category not found");
  const inUse = await Package.countDocuments({ categoryId: req.params.id });
  if (inUse > 0) {
    throw badRequest(
      `Category is used by ${inUse} package(s). Reassign or archive those packages first, or deactivate the category.`
    );
  }
  const deleted = await Category.findByIdAndDelete(req.params.id);
  if (!deleted) throw notFound("Category not found");
  ok(res, { message: "Category deleted." });
});

// ---- Bookings oversight ----
export const listAllBookings = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.managerId === "string" && mongoose.isValidObjectId(req.query.managerId))
    filter.managerId = req.query.managerId;
  if (typeof req.query.paymentStatus === "string")
    filter.paymentStatus = req.query.paymentStatus;
  const bs = (req.query.bookingStatus || req.query.status) as string | undefined;
  if (bs) filter.bookingStatus = bs;
  if (typeof req.query.eventDate === "string" && req.query.eventDate) {
    const day = new Date(req.query.eventDate);
    if (!Number.isNaN(day.getTime())) {
      const next = new Date(day);
      next.setDate(next.getDate() + 1);
      filter.eventDate = { $gte: day, $lt: next };
    }
  }
  if (typeof req.query.customerName === "string" && req.query.customerName.trim()) {
    const rx = new RegExp(escapeRegex(req.query.customerName.trim()), "i");
    const customers = await User.find({ name: rx }).select("_id").lean();
    filter.customerId = { $in: customers.map((c) => c._id) };
  }
  if (req.query.flagged === "true") filter.flagged = true;
  if (req.query.reported === "true") filter.reportedIssue = { $exists: true, $ne: "" };

  const bookings = await Booking.find(filter)
    .sort({ createdAt: -1 })
    .populate("customerId", "name email phone")
    .populate("managerId", "name email businessProfile")
    .populate("packageId", "title")
    .limit(500)
    .lean();
  ok(res, bookings.map((b) => serializeBooking(b)));
});

export const adminBookingAction = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Booking not found");
  const booking = await Booking.findById(req.params.id);
  if (!booking) throw notFound("Booking not found");
  const { action } = req.body;

  if (action === "cancel") {
    if (["Completed", "Rejected", "Cancelled"].includes(booking.bookingStatus)) {
      throw badRequest(`A ${booking.bookingStatus} booking cannot be cancelled.`);
    }
    booking.bookingStatus = "Cancelled";
    await booking.save();
    const [customer, manager] = await Promise.all([
      User.findById(booking.customerId).select("email"),
      User.findById(booking.managerId).select("email"),
    ]);
    const message = `Booking ${booking.bookingCode} (${booking.packageSnapshot.title}) was cancelled by the CaterPro admin team.`;
    if (customer)
      notifyAndEmail({
        userId: booking.customerId,
        email: customer.email,
        type: "booking_cancelled",
        title: "Booking cancelled by admin",
        message,
        bookingId: booking._id,
      });
    if (manager)
      notifyAndEmail({
        userId: booking.managerId,
        email: manager.email,
        type: "booking_cancelled",
        title: "Booking cancelled by admin",
        message,
        bookingId: booking._id,
      });
  } else if (action === "flag") {
    booking.flagged = true;
    await booking.save();
  } else if (action === "unflag") {
    booking.flagged = false;
    await booking.save();
  } else if (action === "resolve-issue") {
    booking.reportedIssue = undefined;
    booking.flagged = false;
    await booking.save();
  }
  ok(res, serializeBooking(booking));
});

export const listAllTransactions = asyncHandler(async (req, res) => {
  const filter: Record<string, unknown> = {};
  if (typeof req.query.status === "string" && req.query.status)
    filter.status = req.query.status;

  const [transactions, totals, awaiting] = await Promise.all([
    Transaction.find(filter)
      .sort({ createdAt: -1 })
      .populate("bookingId", "bookingCode packageSnapshot.title eventDate")
      .populate("customerId", "name email")
      .populate("managerId", "name email businessProfile")
      .limit(500)
      .lean(),
    Transaction.aggregate([
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: { $cond: [{ $eq: ["$status", "Paid"] }, "$amount", 0] } },
          totalPending: { $sum: { $cond: [{ $eq: ["$status", "Pending"] }, "$amount", 0] } },
          successfulTransactions: {
            $sum: { $cond: [{ $eq: ["$status", "Paid"] }, 1, 0] },
          },
        },
      },
    ]),
    Booking.find({ bookingStatus: "Completed", paymentStatus: { $ne: "Paid" } })
      .sort({ eventDate: -1 })
      .populate("customerId", "name email phone")
      .populate("managerId", "name email businessProfile")
      .lean(),
  ]);

  ok(res, {
    transactions,
    totalRevenue: totals[0]?.totalRevenue ?? 0,
    totalPending: totals[0]?.totalPending ?? 0,
    successfulTransactions: totals[0]?.successfulTransactions ?? 0,
    awaitingPayment: awaiting.map((b) => serializeBooking(b)),
  });
});
