import type { Types } from "mongoose";
import { Notification } from "../models/Notification";
import { sendEmail, emailTemplate } from "./email";

/** Create an in-app notification; never throws into request handling. */
export function notify(
  userId: Types.ObjectId | string,
  type: string,
  title: string,
  message: string,
  bookingId?: Types.ObjectId | string
): void {
  Notification.create({ userId, type, title, message, bookingId }).catch((err) =>
    console.error("[notification] create failed:", (err as Error).message)
  );
}

/** Notification + email for the same event. */
export function notifyAndEmail(params: {
  userId: Types.ObjectId | string;
  email?: string;
  type: string;
  title: string;
  message: string;
  bookingId?: Types.ObjectId | string;
}): void {
  notify(params.userId, params.type, params.title, params.message, params.bookingId);
  if (params.email) {
    sendEmail(
      params.email,
      `CaterPro: ${params.title}`,
      emailTemplate(params.title, `<p>${params.message}</p>`)
    );
  }
}
