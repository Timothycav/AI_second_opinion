import { defineConfig } from "drizzle-kit";

/**
 * Drizzle migrations live in ./drizzle. Schema source lives in ./src/db/schema.
 * AIS-3 fills in the first tables.
 */
export default defineConfig({
  schema: "./src/db/schema/*",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "",
  },
  verbose: true,
  strict: true,
});
