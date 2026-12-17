// AIS-41: run drizzle-kit migrate as part of Vercel's deploy, so prod
// schema never again drifts because a human forgot to apply migrations.
//
// Gate: only runs when DATABASE_URL_UNPOOLED is present. That env var is only
// set on the production environment in Vercel, so preview/CI deploys skip
// cleanly without touching prod. For environments where migrations should
// run against a preview DB, set DATABASE_URL_UNPOOLED there too.

import { spawnSync } from "node:child_process";

const unpooled = process.env.DATABASE_URL_UNPOOLED;
if (!unpooled) {
  console.log("[deploy-migrate] DATABASE_URL_UNPOOLED not set; skipping migrations");
  process.exit(0);
}

// drizzle-kit reads dbCredentials.url from drizzle.config.ts, which reads
// process.env.DATABASE_URL. Point it at the unpooled URL for the subprocess
// only — DDL-in-transaction needs the direct connection, not the pooler.
const env = {
  ...process.env,
  DATABASE_URL: unpooled,
};

console.log("[deploy-migrate] applying drizzle migrations against unpooled URL");
const result = spawnSync("npx", ["--no-install", "drizzle-kit", "migrate"], {
  stdio: "inherit",
  env,
});

if (result.status !== 0) {
  console.error(`[deploy-migrate] drizzle-kit migrate exited ${result.status}`);
  process.exit(result.status ?? 1);
}
console.log("[deploy-migrate] migrations applied");
