import mongoose, { Schema, type Document, type Types } from "mongoose";
import {
  BOOKING_STATUSES,
  PAYMENT_STATUSES,
  bookingStatusLabel,
  isAwaitingPayment,
  type BookingStatus,
  type PaymentStatus,
} from "../utils/bookingRules";
import type { IMenuItem } from "./Package";

export interface IBooking extends Document {
  bookingCode: string;
  customerId: Types.ObjectId;
  managerId: Types.ObjectId;
  packageId: Types.ObjectId;
  packageSnapshot: {
    title: string;
    pricePerPerson: number;
    menuItems: IMenuItem[];
  };
  eventType: string;
  eventDate: Date;
  location: string;
  guestCount: number;
  specialInstructions?: string;
  totalAmount: number;
  bookingStatus: BookingStatus;
  paymentStatus: PaymentStatus;
  tran_id?: string;
  review?: { rating: number; comment?: string; createdAt: Date };
  reportedIssue?: string;
  flagged: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const menuItemSchema = new Schema(
  {
    id: String,
    name: String,
    description: String,
    category: String,
    image: String,
  },
  { _id: false }
);

const bookingSchema = new Schema<IBooking>(
  {
    bookingCode: { type: String, required: true, unique: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    managerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    packageId: { type: Schema.Types.ObjectId, ref: "Package", required: true, index: true },
    packageSnapshot: {
      title: { type: String, required: true },
      pricePerPerson: { type: Number, required: true },
      menuItems: { type: [menuItemSchema], default: [] },
    },
    eventType: { type: String, required: true, trim: true },
    eventDate: { type: Date, required: true },
    location: { type: String, required: true, trim: true },
    guestCount: { type: Number, required: true, min: 1 },
    specialInstructions: { type: String, trim: true },
    totalAmount: { type: Number, required: true, min: 0 },
    bookingStatus: { type: String, enum: BOOKING_STATUSES, default: "Pending", index: true },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: "Pending", index: true },
    tran_id: { type: String },
    review: {
      type: new Schema(
        {
          rating: { type: Number, min: 1, max: 5, required: true },
          comment: { type: String, trim: true },
          createdAt: { type: Date, default: Date.now },
        },
        { _id: false }
      ),
      default: undefined,
    },
    reportedIssue: { type: String, trim: true },
    flagged: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export const Booking =
  (mongoose.models.Booking as mongoose.Model<IBooking>) ||
  mongoose.model<IBooking>("Booking", bookingSchema);

/** Add derived payment fields: awaitingPayment flag + display label. */
export function serializeBooking(b: IBooking | Record<string, unknown>) {
  const obj =
    typeof (b as IBooking).toObject === "function"
      ? (b as IBooking).toObject()
      : { ...(b as Record<string, unknown>) };
  const bs = obj.bookingStatus as BookingStatus;
  const ps = obj.paymentStatus as PaymentStatus;
  return {
    ...obj,
    awaitingPayment: isAwaitingPayment(bs, ps),
    statusLabel: bookingStatusLabel(bs, ps),
  };
}
