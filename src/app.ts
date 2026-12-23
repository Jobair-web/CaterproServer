import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middleware/error";
import { globalLimiter } from "./middleware/rateLimit";
import routes from "./routes";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
  // Allow non-browser clients (no Origin), allow-listed origins, and
  // SSLCommerz gateway form posts (success/fail/cancel callbacks).
  const clean = origin?.replace(/\/+$/, "");
  if (
    !origin ||
    (clean && env.corsOrigins.includes(clean)) ||
    clean === "https://sandbox.sslcommerz.com" ||
    clean === "https://securepay.sslcommerz.com"
  ) {
          callback(null, true);
        } else {
          callback(new Error(`Origin ${origin} is not allowed by CORS`));
        }
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: "1mb" }));
  // SSLCommerz callbacks arrive as application/x-www-form-urlencoded.
  app.use(express.urlencoded({ extended: true, limit: "1mb" }));

  app.use("/api", globalLimiter, routes);
  app.use("/api", notFoundHandler);
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
