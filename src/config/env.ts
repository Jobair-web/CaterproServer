import dotenv from "dotenv";

dotenv.config();

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

const clientUrl = trimSlash(process.env.CLIENT_URL || "http://localhost:3000");

export const env = {
  nodeEnv: process.env.NODE_ENV || "development",
  isProduction: process.env.NODE_ENV === "production",
  port: Number(process.env.PORT || 5000),
  mongodbUri: process.env.MONGODB_URI || "",
  clientUrl,
  serverUrl: trimSlash(process.env.SERVER_URL || "http://localhost:5000"),
  corsOrigins: (process.env.CORS_ORIGINS || clientUrl)
    .split(",")
    .map((s) => trimSlash(s.trim()))
    .filter(Boolean),
  jwksUrl:
    process.env.BETTER_AUTH_JWKS_URL || `${clientUrl}/api/auth/jwks`,
  jwtIssuer: process.env.JWT_ISSUER || clientUrl,
  jwtAudience: process.env.JWT_AUDIENCE || clientUrl,
  // Dev-only auth bypass; hard-disabled in production regardless of the flag.
  allowDevAuth:
    process.env.ALLOW_DEV_AUTH === "true" &&
    process.env.NODE_ENV !== "production",
  geminiApiKey: process.env.GEMINI_API_KEY || "",
  geminiModel: process.env.GEMINI_MODEL || "gemini-2.0-flash",
  sslcommerz: {
    storeId: process.env.SSLCOMMERZ_STORE_ID || "",
    storePassword: process.env.SSLCOMMERZ_STORE_PASSWORD || "",
    // SSLCOMMERZ_IS_LIVE=true selects live endpoints; SSLCOMMERZ_IS_SANDBOX=false is an accepted alias.
    isSandbox:
      process.env.SSLCOMMERZ_IS_LIVE !== "true" &&
      process.env.SSLCOMMERZ_IS_SANDBOX !== "false",
  },
  smtp: {
    host: process.env.SMTP_HOST || "",
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === "true",
    user: process.env.SMTP_USER || "",
    pass: process.env.SMTP_PASS || "",
    from: process.env.SMTP_FROM || "CaterPro <no-reply@caterpro.local>",
  },
  contactInboxEmail: process.env.CONTACT_INBOX_EMAIL || "admin@caterpro.com",
};

/** Log clear warnings for missing vars; never crash (health must still answer). */
export function warnMissingEnv(): void {
  const missing: string[] = [];
  if (!env.mongodbUri) missing.push("MONGODB_URI (database features disabled)");
  if (!env.geminiApiKey) missing.push("GEMINI_API_KEY (AI assistant returns 503)");
  if (!env.sslcommerz.storeId || !env.sslcommerz.storePassword)
    missing.push("SSLCOMMERZ_STORE_ID / SSLCOMMERZ_STORE_PASSWORD (payments return 503)");
  if (!env.smtp.host) missing.push("SMTP_HOST (emails will be logged, not sent)");
  for (const m of missing) console.warn(`[env] Missing ${m}`);
  if (env.allowDevAuth)
    console.warn("[env] ALLOW_DEV_AUTH is ON — x-dev-user-email header authenticates requests. Local dev only!");
}
