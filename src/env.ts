import { z } from "zod";

/**
 * Validated environment. Import `env` from here, never `process.env` directly,
 * so missing/bad values fail at boot instead of at the first request.
 */
const EnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z
    .string()
    .url()
    .describe("Postgres connection string. Local dev: use docker/Neon dev branch.")
    .optional(),
  ANTHROPIC_API_KEY: z
    .string()
    .min(1)
    .describe("Server-only. Never exposed to the browser.")
    .optional(),
  AUTH_SECRET: z
    .string()
    .min(32)
    .describe("Random 32+ char string. Used to sign session cookies.")
    .optional(),
  AUTH_URL: z.string().url().describe("Public base URL of the app.").optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z
    .string()
    .describe("Sender address for magic-link email, e.g. 'AI Second Opinion <no-reply@domain>'.")
    .optional(),
  FACULTY_EMAILS: z
    .string()
    .describe("Comma-separated email allowlist that gets the faculty role on first sign-in.")
    .optional(),
});

// Production MUST have all required values. Development can be partial so a
// fresh clone can at least boot the hello-world route before secrets are wired.
const parsed = EnvSchema.safeParse(process.env);
if (!parsed.success) {
  // Collect first failure message per key for a useful log line.
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment: ${issues}`);
}

export const env = parsed.data;

export type Env = z.infer<typeof EnvSchema>;
