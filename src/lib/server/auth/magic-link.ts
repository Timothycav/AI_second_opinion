import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db } from "@/db/client";
import { users, verificationTokens, type User } from "@/db/schema";
import { env } from "@/env";

import { MAGIC_LINK_TOKEN_TTL_SECONDS } from "./constants";
import { recordAndEnforceMagicLinkRateLimit } from "./rate-limit";
import { normalizeEmail, roleForEmail } from "./roles";
import { generateMagicLinkToken, hashMagicLinkToken } from "./tokens";
import { sendMagicLinkEmail } from "../email/mailer";
import { type UtmRow } from "../analytics/utm";

export class InvalidMagicLinkError extends Error {
  constructor(public readonly reason: "unknown" | "expired" | "consumed") {
    super(`magic-link invalid: ${reason}`);
  }
}

export async function requestMagicLink(params: {
  email: string;
  ipAddress: string;
  baseUrl: string;
}): Promise<void> {
  const email = normalizeEmail(params.email);
  await recordAndEnforceMagicLinkRateLimit({ email, ipAddress: params.ipAddress });

  const { raw, hash } = generateMagicLinkToken();
  const expiresAt = new Date(Date.now() + MAGIC_LINK_TOKEN_TTL_SECONDS * 1000);

  await db().insert(verificationTokens).values({
    tokenHash: hash,
    email,
    expiresAt,
  });

  const url = new URL("/api/auth/verify", params.baseUrl);
  url.searchParams.set("token", raw);
  await sendMagicLinkEmail({ to: email, url: url.toString() });
}

export async function consumeMagicLink(
  rawToken: string,
  utm?: UtmRow,
): Promise<User> {
  const hash = hashMagicLinkToken(rawToken);
  const now = new Date();

  const client = db();

  const [row] = await client
    .select()
    .from(verificationTokens)
    .where(and(eq(verificationTokens.tokenHash, hash), isNull(verificationTokens.consumedAt)))
    .limit(1);

  if (!row) throw new InvalidMagicLinkError("unknown");
  if (row.expiresAt.getTime() <= now.getTime()) throw new InvalidMagicLinkError("expired");

  // Mark consumed first so a double-click can't produce two sessions.
  const marked = await client
    .update(verificationTokens)
    .set({ consumedAt: now })
    .where(
      and(eq(verificationTokens.tokenHash, hash), isNull(verificationTokens.consumedAt)),
    )
    .returning({ tokenHash: verificationTokens.tokenHash });
  if (marked.length === 0) throw new InvalidMagicLinkError("consumed");

  const email = row.email;
  const role = roleForEmail(email);

  const [existing] = await client.select().from(users).where(eq(users.email, email)).limit(1);
  if (existing) {
    // Promote to faculty if the allowlist was updated after signup; never
    // demote faculty back to student implicitly.
    if (existing.role !== role && role === "faculty") {
      const [promoted] = await client
        .update(users)
        .set({ role })
        .where(eq(users.id, existing.id))
        .returning();
      if (promoted) return promoted;
    }
    return existing;
  }

  const [created] = await client
    .insert(users)
    .values({ email, role, ...utm })
    .returning();
  if (!created) throw new Error("Failed to create user");
  return created;
}

export function publicBaseUrl(fallback: string): string {
  return env.AUTH_URL ?? fallback;
}
