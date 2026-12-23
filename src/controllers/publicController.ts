import type { Request, Response } from "express";
import mongoose from "mongoose";
import { dbStatus } from "../config/db";
import { env } from "../config/env";
import { Booking } from "../models/Booking";
import { Category } from "../models/Category";
import { ContactMessage, NewsletterSubscriber } from "../models/Misc";
import { Package, PUBLIC_PACKAGE_FILTER } from "../models/Package";
import { sendEmail, emailTemplate } from "../services/email";
import { asyncHandler, badRequest, notFound } from "../utils/errors";
import { escapeRegex, parsePackageQuery } from "../utils/packageQuery";
import { ok } from "../utils/response";

export const health = (_req: Request, res: Response) => {
  res.json({ ok: true, db: dbStatus() });
};

/** Resolve category param (id or slug) to an ObjectId, or null if unknown. */
async function resolveCategoryId(category: string) {
  if (mongoose.isValidObjectId(category)) {
    const byId = await Category.findById(category).select("_id").lean();
    if (byId) return byId._id;
  }
  const bySlug = await Category.findOne({ slug: category.toLowerCase() })
    .select("_id")
    .lean();
  return bySlug?._id ?? null;
}

export const listPackages = asyncHandler(async (req, res) => {
  let parsed;
  try {
    parsed = parsePackageQuery(req.query as Record<string, unknown>);
  } catch (err) {
    throw badRequest((err as Error).message);
  }

  const filter: Record<string, unknown> = { ...PUBLIC_PACKAGE_FILTER };
  if (parsed.q) {
    const rx = new RegExp(escapeRegex(parsed.q), "i");
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (parsed.minPrice !== undefined || parsed.maxPrice !== undefined) {
    filter.pricePerPerson = {
      ...(parsed.minPrice !== undefined ? { $gte: parsed.minPrice } : {}),
      ...(parsed.maxPrice !== undefined ? { $lte: parsed.maxPrice } : {}),
    };
  }
  if (parsed.category) {
    const categoryId = await resolveCategoryId(parsed.category);
    if (!categoryId) {
      return ok(res, { items: [], total: 0, totalPages: 0, page: parsed.page, limit: parsed.limit });
    }
    filter.categoryId = categoryId;
  }

  const [items, total] = await Promise.all([
    Package.find(filter)
      .populate("categoryId", "name slug")
      .populate("managerId", "name image businessProfile")
      .sort(parsed.sortSpec)
      .skip(parsed.skip)
      .limit(parsed.limit)
      .lean(),
    Package.countDocuments(filter),
  ]);

  ok(res, {
    items,
    total,
    totalPages: Math.ceil(total / parsed.limit),
    page: parsed.page,
    limit: parsed.limit,
  });
});

export const featuredPackages = asyncHandler(async (req, res) => {
  const limitRaw = Number(req.query.limit || 6);
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 24) : 6;
  const items = await Package.find(PUBLIC_PACKAGE_FILTER)
    .populate("categoryId", "name slug")
    .populate("managerId", "name image businessProfile")
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean();
  ok(res, items);
});

export const getPackage = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound("Package not found");
  const pkg = await Package.findById(req.params.id)
    .populate("categoryId", "name slug")
    .populate("managerId", "name image businessProfile");
  if (!pkg) throw notFound("Package not found");

  const isPublic = pkg.isPublished && pkg.isAvailable && !pkg.isArchived;
  if (!isPublic) {
    const user = req.user; // set by optionalAuth when a token is present
    const isOwner = user && pkg.managerId._id.toString() === user._id.toString();
    if (!isOwner && user?.role !== "admin") throw notFound("Package not found");
  }
  ok(res, pkg);
});

export const listCategories = asyncHandler(async (_req, res) => {
  const categories = await Category.find({ isActive: { $ne: false } })
    .sort({ name: 1 })
    .lean();
  ok(res, categories);
});

export const testimonials = asyncHandler(async (req, res) => {
  const limitRaw = Number(req.query.limit || 6);
  const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 24) : 6;
  const bookings = await Booking.find({ "review.rating": { $exists: true } })
    .sort({ "review.createdAt": -1 })
    .limit(limit)
    .populate("customerId", "name image")
    .select("review packageSnapshot.title customerId createdAt")
    .lean();

  const items = bookings.map((b) => ({
    id: b._id,
    rating: b.review?.rating,
    comment: b.review?.comment ?? "",
    createdAt: b.review?.createdAt,
    customerName:
      (b.customerId as unknown as { name?: string })?.name ?? "CaterPro Customer",
    customerImage:
      (b.customerId as unknown as { image?: string })?.image ?? null,
    packageTitle: b.packageSnapshot?.title ?? "",
  }));
  ok(res, items);
});

export const contact = asyncHandler(async (req, res) => {
  const { name, email, subject, message } = req.body;
  await ContactMessage.create({ name, email, subject, message }).catch((err) =>
    console.error("[contact] store failed:", (err as Error).message)
  );
  sendEmail(
    env.contactInboxEmail,
    `CaterPro contact: ${subject || "New message"}`,
    emailTemplate(
      "New contact message",
      `<p><strong>${name}</strong> (${email})</p><p>${message}</p>`
    )
  );
  ok(res, { message: "Thanks for reaching out. We will get back to you soon." }, 201);
});

export const newsletter = asyncHandler(async (req, res) => {
  const { email } = req.body;
  const existing = await NewsletterSubscriber.findOne({ email });
  if (!existing) await NewsletterSubscriber.create({ email });
  ok(res, { message: "Subscribed successfully." }, existing ? 200 : 201);
});
