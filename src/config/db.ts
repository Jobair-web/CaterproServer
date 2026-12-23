import mongoose from "mongoose";
import { env } from "./env";

export async function connectDb(): Promise<void> {
  if (!env.mongodbUri) {
    console.warn("[db] MONGODB_URI not set — starting without a database connection.");
    return;
  }
  try {
    await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 8000 });
    console.log("[db] Connected to MongoDB");
  } catch (err) {
    // Do not crash: /api/health must respond even when Mongo is down.
    console.error("[db] MongoDB connection failed:", (err as Error).message);
  }
}

export function dbStatus(): "up" | "down" {
  return mongoose.connection.readyState === 1 ? "up" : "down";
}
