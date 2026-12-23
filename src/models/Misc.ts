import mongoose, { Schema, type Document } from "mongoose";

export interface INewsletterSubscriber extends Document {
  email: string;
  createdAt: Date;
  updatedAt: Date;
}

const newsletterSchema = new Schema<INewsletterSubscriber>(
  { email: { type: String, required: true, unique: true, lowercase: true, trim: true } },
  { timestamps: true }
);

export const NewsletterSubscriber =
  (mongoose.models.NewsletterSubscriber as mongoose.Model<INewsletterSubscriber>) ||
  mongoose.model<INewsletterSubscriber>("NewsletterSubscriber", newsletterSchema);

export interface IContactMessage extends Document {
  name: string;
  email: string;
  subject?: string;
  message: string;
  createdAt: Date;
  updatedAt: Date;
}

const contactSchema = new Schema<IContactMessage>(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    subject: { type: String, trim: true },
    message: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

export const ContactMessage =
  (mongoose.models.ContactMessage as mongoose.Model<IContactMessage>) ||
  mongoose.model<IContactMessage>("ContactMessage", contactSchema);
