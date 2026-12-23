import mongoose, { Schema, type Document, type Types } from "mongoose";

export type TransactionStatus = "Pending" | "Paid" | "Failed" | "Refunded";

export interface ITransaction extends Document {
  tran_id: string;
  bookingId: Types.ObjectId;
  customerId: Types.ObjectId;
  managerId: Types.ObjectId;
  amount: number;
  currency: string;
  gateway: string;
  method?: string;
  val_id?: string;
  status: TransactionStatus;
  gatewayResponse?: Record<string, unknown>;
  verifiedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const transactionSchema = new Schema<ITransaction>(
  {
    tran_id: { type: String, required: true, unique: true, index: true },
    bookingId: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    managerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT" },
    gateway: { type: String, default: "SSLCommerz" },
    method: { type: String },
    val_id: { type: String },
    status: {
      type: String,
      enum: ["Pending", "Paid", "Failed", "Refunded"],
      default: "Pending",
      index: true,
    },
    gatewayResponse: { type: Schema.Types.Mixed },
    verifiedAt: { type: Date },
  },
  { timestamps: true }
);

export const Transaction =
  (mongoose.models.Transaction as mongoose.Model<ITransaction>) ||
  mongoose.model<ITransaction>("Transaction", transactionSchema);
