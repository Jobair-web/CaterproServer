import mongoose from "mongoose";
import { Notification } from "../models/Notification";
import { Package } from "../models/Package";
import { serializeUser } from "../models/User";
import { asyncHandler, badRequest, notFound } from "../utils/errors";
import { ok } from "../utils/response";

export const getMe = asyncHandler(async (req, res) => {
  ok(res, serializeUser(req.user!));
});

export const updateMe = asyncHandler(async (req, res) => {
  const user = req.user!;
  const { name, phone, image, businessProfile } = req.body;
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (image !== undefined) user.image = image;
  if (businessProfile !== undefined) {
    // Business profile is a manager concept; ignore for other roles.
    if (user.role === "manager" || user.role === "admin") {
      user.businessProfile = { ...(user.businessProfile ?? {}), ...businessProfile };
    }
  }
  await user.save();
  ok(res, serializeUser(user));
});

export const getWishlist = asyncHandler(async (req, res) => {
  const ids = req.user!.wishlist ?? [];
  const packages = await Package.find({ _id: { $in: ids } })
    .populate("categoryId", "name slug")
    .lean();
  ok(res, { items: packages, wishlist: ids.map((id) => id.toString()) });
});

/** POST adds to the wishlist (idempotent); DELETE removes. Returns the updated id list. */
export const toggleWishlist = asyncHandler(async (req, res) => {
  const { packageId } = req.params;
  if (!mongoose.isValidObjectId(packageId)) throw badRequest("Invalid package id");
  const pkg = await Package.findById(packageId).select("_id");
  if (!pkg) throw notFound("Package not found");

  const user = req.user!;
  const list = (user.wishlist ?? []).map((id) => id.toString());
  const added = !list.includes(packageId);
  if (added) list.push(packageId);
  user.wishlist = list as unknown as typeof user.wishlist;
  await user.save();
  ok(res, { wishlist: list, added });
});

export const removeFromWishlist = asyncHandler(async (req, res) => {
  const user = req.user!;
  user.wishlist = (user.wishlist ?? []).filter(
    (id) => id.toString() !== req.params.packageId
  ) as typeof user.wishlist;
  await user.save();
  ok(res, { wishlist: user.wishlist.map((id) => id.toString()) });
});

export const listNotifications = asyncHandler(async (req, res) => {
  const items = await Notification.find({ userId: req.user!._id })
    .sort({ createdAt: -1 })
    .limit(100)
    .lean();
  const unreadCount = items.filter((n) => !n.isRead).length;
  ok(res, { items, unreadCount });
});

export const markNotificationRead = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Notification not found");
  const n = await Notification.findOneAndUpdate(
    { _id: req.params.id, userId: req.user!._id },
    { isRead: true },
    { new: true }
  );
  if (!n) throw notFound("Notification not found");
  ok(res, n);
});

export const markAllNotificationsRead = asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user!._id, isRead: false }, { isRead: true });
  ok(res, { message: "All notifications marked as read" });
});
