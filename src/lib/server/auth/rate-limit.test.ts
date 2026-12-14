import { randomUUID } from "node:crypto";

import { afterAll, describe, expect, it } from "vitest";

import { db } from "@/db/client";
import { env } from "@/env";

import {
  RATE_LIMIT_PER_EMAIL,
  RATE_LIMIT_PER_IP,
} from "./constants";
import {
  RateLimitError,
  recordAndEnforceMagicLinkRateLimit,
} from "./rate-limit";
import { magicLinkRequests } from "@/db/schema";
import { eq, or } from "drizzle-orm";

const hasDb = Boolean(env.DATABASE_URL);
const describeDb = hasDb ? describe : describe.skip;

describeDb("magic-link rate limiter (DB-backed)", () => {
  const runId = randomUUID();
  const email = `ratelimit-${runId}@test.local`;
  const ip = `203.0.113.${(Math.floor(Math.random() * 254) + 1).toString()}`;

  afterAll(async () => {
    await db()
      .delete(magicLinkRequests)
      .where(or(eq(magicLinkRequests.email, email), eq(magicLinkRequests.ipAddress, ip)));
  });

  it("throws on the Nth+1 request for the same email", async () => {
    for (let i = 0; i < RATE_LIMIT_PER_EMAIL; i++) {
      await recordAndEnforceMagicLinkRateLimit({
        email,
        ipAddress: `203.0.113.${i + 10}`,
      });
    }
    await expect(
      recordAndEnforceMagicLinkRateLimit({
        email,
        ipAddress: `203.0.113.${RATE_LIMIT_PER_EMAIL + 10}`,
      }),
    ).rejects.toBeInstanceOf(RateLimitError);
  });

  it("throws on the Nth+1 request from the same IP across emails", async () => {
    for (let i = 0; i < RATE_LIMIT_PER_IP; i++) {
      await recordAndEnforceMagicLinkRateLimit({
        email: `ip-${runId}-${i}@test.local`,
        ipAddress: ip,
      });
    }
    await expect(
      recordAndEnforceMagicLinkRateLimit({
        email: `ip-${runId}-flood@test.local`,
        ipAddress: ip,
      }),
    ).rejects.toMatchObject({ scope: "ip" });

    // Cleanup the extra emails from the IP test so it doesn't leak to other
    // runs; keyed by the shared runId suffix.
    const extraEmails = Array.from({ length: RATE_LIMIT_PER_IP }, (_, i) => `ip-${runId}-${i}@test.local`);
    for (const e of extraEmails) {
      await db().delete(magicLinkRequests).where(eq(magicLinkRequests.email, e));
    }
  });
});
