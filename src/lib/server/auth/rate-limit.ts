import "server-only";

import { and, eq, gte, sql } from "drizzle-orm";

import { db } from "@/db/client";
import { magicLinkRequests } from "@/db/schema";

import {
  RATE_LIMIT_PER_EMAIL,
  RATE_LIMIT_PER_IP,
  RATE_LIMIT_WINDOW_SECONDS,
} from "./constants";

export class RateLimitError extends Error {
  readonly scope: "email" | "ip";
  constructor(scope: "email" | "ip") {
    super(`magic-link rate limit exceeded (${scope})`);
    this.scope = scope;
  }
}

export async function recordAndEnforceMagicLinkRateLimit(params: {
  email: string;
  ipAddress: string;
}): Promise<void> {
  const client = db();
  const windowStart = new Date(Date.now() - RATE_LIMIT_WINDOW_SECONDS * 1000);

  const [emailCount, ipCount] = await Promise.all([
    client
      .select({ c: sql<number>`count(*)::int` })
      .from(magicLinkRequests)
      .where(
        and(
          eq(magicLinkRequests.email, params.email),
          gte(magicLinkRequests.requestedAt, windowStart),
        ),
      ),
    client
      .select({ c: sql<number>`count(*)::int` })
      .from(magicLinkRequests)
      .where(
        and(
          eq(magicLinkRequests.ipAddress, params.ipAddress),
          gte(magicLinkRequests.requestedAt, windowStart),
        ),
      ),
  ]);

  if ((emailCount[0]?.c ?? 0) >= RATE_LIMIT_PER_EMAIL) throw new RateLimitError("email");
  if ((ipCount[0]?.c ?? 0) >= RATE_LIMIT_PER_IP) throw new RateLimitError("ip");

  await client.insert(magicLinkRequests).values({
    email: params.email,
    ipAddress: params.ipAddress,
  });
}
