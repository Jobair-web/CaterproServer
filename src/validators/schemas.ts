import { z } from "zod";
import { MENU_CATEGORIES } from "../models/Package";
import { BOOKING_STATUSES } from "../utils/bookingRules";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const contactSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  subject: z.string().trim().max(200).optional(),
  message: z.string().trim().min(5).max(5000),
});

export const newsletterSchema = z.object({
  email: z.string().trim().email(),
});

const businessProfileSchema = z.object({
  businessName: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  contactNumber: z.string().trim().max(30).optional(),
  address: z.string().trim().max(500).optional(),
  businessImage: z.string().trim().max(2000).optional(),
});

// NOTE: role / isActive intentionally absent — Zod strips them.
export const updateMeSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().max(30).optional(),
  image: z.string().trim().max(2000).optional(),
  businessProfile: businessProfileSchema.optional(),
});

const menuItemSchema = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(MENU_CATEGORIES),
  image: z.string().trim().max(2000).optional(),
});

// NOTE: managerId / isArchived absent — server decides ownership & archiving.
export const packageCreateSchema = z.object({
  categoryId: objectId,
  title: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(5000),
  images: z.array(z.string().trim().max(2000)).max(10).default([]),
  pricePerPerson: z.number().positive("pricePerPerson must be greater than 0"),
  minGuests: z.number().int().min(1),
  menuItems: z.array(menuItemSchema).max(100).default([]),
  additionalInfo: z.string().trim().max(5000).optional(),
  isAvailable: z.boolean().optional(),
  isPublished: z.boolean().optional(),
});

export const packageUpdateSchema = packageCreateSchema.partial().extend({
  isArchived: z.boolean().optional(),
});

// NOTE: totalAmount / price / statuses absent — computed & controlled server-side.
export const bookingCreateSchema = z.object({
  packageId: objectId,
  eventType: z.string().trim().min(2).max(100),
  eventDate: z.coerce.date(),
  location: z.string().trim().min(3).max(500),
  guestCount: z.number().int("guestCount must be a whole number").min(1),
  specialInstructions: z.string().trim().max(2000).optional(),
});

export const bookingStatusSchema = z.object({
  status: z.enum(BOOKING_STATUSES),
});

export const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000).optional(),
});

export const reportSchema = z.object({
  issue: z.string().trim().min(5).max(2000),
});

export const categoryCreateSchema = z.object({
  name: z.string().trim().min(2).max(100),
  slug: z.string().trim().max(100).optional(),
  description: z.string().trim().max(1000).optional(),
  imageOrIcon: z.string().trim().max(2000).optional(),
  isActive: z.boolean().optional(),
});

export const categoryUpdateSchema = categoryCreateSchema.partial();

export const adminCreateManagerSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8, "Password must be at least 8 characters").max(200),
  businessProfile: businessProfileSchema.optional(),
});

export const adminUpdateUserSchema = z.object({
  role: z.enum(["customer", "manager", "admin"]).optional(),
  isActive: z.boolean().optional(),
});

export const adminBookingActionSchema = z.object({
  action: z.enum(["cancel", "flag", "unflag", "resolve-issue"]),
});

export const aiAssistantSchema = z.object({
  message: z.string().trim().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "model"]),
        content: z.string().max(4000),
      })
    )
    .max(20)
    .optional(),
});

export const paymentInitSchema = z.object({
  bookingId: objectId,
});
