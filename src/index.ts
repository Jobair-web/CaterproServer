import { createApp } from "./app";
import { connectDb } from "./config/db";
import { env, warnMissingEnv } from "./config/env";

async function main() {
  warnMissingEnv();
  await connectDb();
  const app = createApp();
  app.listen(env.port, () => {
    console.log(`[server] CaterPro API listening on http://localhost:${env.port}`);
    console.log(`[server] Health: http://localhost:${env.port}/api/health`);
  });
}

main().catch((err) => {
  console.error("[server] Failed to start:", err);
  process.exit(1);
});
