import mongoose, { Schema, type Document, type Types } from "mongoose";

export const MENU_CATEGORIES = ["Main Course", "Appetizer", "Dessert", "Beverage"] as const;
export type MenuCategory = (typeof MENU_CATEGORIES)[number];

export interface IMenuItem {
  id: string;
  name: string;
  description?: string;
  category: MenuCategory;
  image?: string;
}

export interface IPackage extends Document {
  managerId: Types.ObjectId;
  categoryId: Types.ObjectId;
  title: string;
  description: string;
  images: string[];
  pricePerPerson: number;
  minGuests: number;
  menuItems: IMenuItem[];
  additionalInfo?: string;
  isAvailable: boolean;
  isPublished: boolean;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const menuItemSchema = new Schema<IMenuItem>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    category: { type: String, enum: MENU_CATEGORIES, required: true },
    image: { type: String, trim: true },
  },
  { _id: false }
);

const packageSchema = new Schema<IPackage>(
  {
    managerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    images: [{ type: String }],
    pricePerPerson: { type: Number, required: true, min: [0.01, "pricePerPerson must be greater than 0"] },
    minGuests: { type: Number, required: true, min: 1 },
    menuItems: { type: [menuItemSchema], default: [] },
    additionalInfo: { type: String, trim: true },
    isAvailable: { type: Boolean, default: true },
    isPublished: { type: Boolean, default: false },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true }
);

packageSchema.index({ title: "text", description: "text" });

export const Package =
  (mongoose.models.Package as mongoose.Model<IPackage>) ||
  mongoose.model<IPackage>("Package", packageSchema);

/** Filter fragment for publicly visible packages. */
export const PUBLIC_PACKAGE_FILTER = {
  isPublished: true,
  isAvailable: true,
  isArchived: { $ne: true },
};
