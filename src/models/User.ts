import mongoose, { Schema, type Document, type Types } from "mongoose";
import type { Role } from "../utils/bookingRules";

export interface IBusinessProfile {
  businessName?: string;
  description?: string;
  contactNumber?: string;
  address?: string;
  businessImage?: string;
}

/**
 * Mirrors the BetterAuth user record. BetterAuth (in the Next.js client,
 * MongoDB adapter) owns creation/auth; this model maps to the SAME
 * collection ("user") and reads/writes the additional fields.
 */
export interface IUser extends Document {
  name: string;
  email: string;
  emailVerified?: boolean;
  image?: string;
  phone?: string;
  role: Role;
  isActive: boolean;
  businessProfile?: IBusinessProfile;
  wishlist: Types.ObjectId[];
  createdAt: Date;
  updatedAt: Date;
}

const businessProfileSchema = new Schema<IBusinessProfile>(
  {
    businessName: { type: String, trim: true },
    description: { type: String, trim: true },
    contactNumber: { type: String, trim: true },
    address: { type: String, trim: true },
    businessImage: { type: String, trim: true },
  },
  { _id: false }
);

const userSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String },
    phone: { type: String, trim: true },
    role: { type: String, enum: ["customer", "manager", "admin"], default: "customer" },
    isActive: { type: Boolean, default: true },
    businessProfile: { type: businessProfileSchema, default: undefined },
    wishlist: [{ type: Schema.Types.ObjectId, ref: "Package" }],
  },
  { timestamps: true, collection: "user" }
);

export const User =
  (mongoose.models.User as mongoose.Model<IUser>) ||
  mongoose.model<IUser>("User", userSchema);

/** Public-safe shape (never leaks internal fields). */
export function serializeUser(u: IUser) {
  return {
    id: u._id.toString(),
    _id: u._id.toString(),
    name: u.name,
    email: u.email,
    emailVerified: !!u.emailVerified,
    image: u.image ?? null,
    phone: u.phone ?? null,
    role: u.role,
    isActive: u.isActive,
    businessProfile: u.businessProfile ?? null,
    wishlist: (u.wishlist ?? []).map((id) => id.toString()),
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}
