import nodemailer, { type Transporter } from "nodemailer";
import { env } from "../config/env";

let transporter: Transporter | null = null;
if (env.smtp.host) {
  transporter = nodemailer.createTransport({
    host: env.smtp.host,
    port: env.smtp.port,
    secure: env.smtp.secure,
    auth: env.smtp.user ? { user: env.smtp.user, pass: env.smtp.pass } : undefined,
  });
}

/**
 * Fire-and-forget email. Never throws into request handling; when SMTP is
 * not configured the message is logged instead (dev fallback).
 */
export function sendEmail(to: string | string[], subject: string, html: string): void {
  const recipients = Array.isArray(to) ? to.filter(Boolean) : [to];
  if (recipients.length === 0) return;

  if (!transporter) {
    console.log(`[email:log] To: ${recipients.join(", ")} | Subject: ${subject}`);
    return;
  }
  transporter
    .sendMail({ from: env.smtp.from, to: recipients.join(","), subject, html })
    .catch((err) => console.error("[email] send failed:", (err as Error).message));
}

export function emailTemplate(heading: string, bodyHtml: string): string {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto">
    <h2 style="color:#14532d">${heading}</h2>
    ${bodyHtml}
    <p style="color:#666;font-size:12px;margin-top:24px">CaterPro — catering, handled beautifully.</p>
  </div>`;
}
