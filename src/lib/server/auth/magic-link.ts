import "server-only";

import { and, eq, isNull } from "drizzle-orm";

import { db, type DbTx } from "@/db/client";
import { users, verificationTokens, type User, type UserRole } from "@/db/schema";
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

export interface ConsumeMagicLinkOptions<R> {
  /**
   * Called inside the same transaction as the token consume + user load, after
   * the user row is settled. Throwing from here rolls back the token consume —
   * that's the whole point, so a downstream failure doesn't spend the token.
   */
  afterLoad?: (tx: DbTx, user: User) => Promise<R>;
  /**
   * Overrides the role assigned at user creation. Used by the verify route when
   * the session is landing on a /join/<code> invite so a .edu-email student is
   * not auto-provisioned as faculty. Ignored for existing users.
   */
  roleOverride?: UserRole;
  /**
   * Development-only hook so the smoke suite can force a throw inside the
   * transaction and assert the token survives. Guarded by env in the caller.
   */
  _testHooks?: { throwAfterConsume?: boolean };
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

export async function consumeMagicLink<R = undefined>(
  rawToken: string,
  utm?: UtmRow,
  options?: ConsumeMagicLinkOptions<R>,
): Promise<{ user: User; extra: R }> {
  const hash = hashMagicLinkToken(rawToken);
  const now = new Date();

  return db().transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(verificationTokens)
      .where(and(eq(verificationTokens.tokenHash, hash), isNull(verificationTokens.consumedAt)))
      .limit(1);

    if (!row) throw new InvalidMagicLinkError("unknown");
    if (row.expiresAt.getTime() <= now.getTime()) throw new InvalidMagicLinkError("expired");

    // Mark consumed first so a concurrent double-click can't produce two
    // sessions — the second UPDATE finds zero rows and throws "consumed".
    // The outer transaction means if anything after this throws, the mark
    // rolls back and the token stays re-usable.
    const marked = await tx
      .update(verificationTokens)
      .set({ consumedAt: now })
      .where(
        and(eq(verificationTokens.tokenHash, hash), isNull(verificationTokens.consumedAt)),
      )
      .returning({ tokenHash: verificationTokens.tokenHash });
    if (marked.length === 0) throw new InvalidMagicLinkError("consumed");

    if (options?._testHooks?.throwAfterConsume) {
      throw new Error("magic-link: _testHooks.throwAfterConsume fired");
    }

    const email = row.email;
    const role: UserRole = options?.roleOverride ?? roleForEmail(email);

    let user: User;
    const [existing] = await tx.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      // Promote to faculty if the allowlist was updated after signup; never
      // demote faculty back to student implicitly.
      if (existing.role !== role && role === "faculty") {
        const [promoted] = await tx
          .update(users)
          .set({ role })
          .where(eq(users.id, existing.id))
          .returning();
        user = promoted ?? existing;
      } else {
        user = existing;
      }
    } else {
      const [created] = await tx
        .insert(users)
        .values({ email, role, ...utm })
        .returning();
      if (!created) throw new Error("Failed to create user");
      user = created;
    }

    const extra = options?.afterLoad
      ? await options.afterLoad(tx, user)
      : (undefined as R);
    return { user, extra };
  });
}

export function publicBaseUrl(fallback: string): string {
  return env.AUTH_URL ?? fallback;
}
