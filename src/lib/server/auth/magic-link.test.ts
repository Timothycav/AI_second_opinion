import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { db } from "@/db/client";
import { env } from "@/env";
import { magicLinkRequests, users, verificationTokens } from "@/db/schema";
import { and, eq } from "drizzle-orm";

import {
  InvalidMagicLinkError,
  consumeMagicLink,
  requestMagicLink,
} from "./magic-link";
import { hashMagicLinkToken } from "./tokens";

const hasDb = Boolean(env.DATABASE_URL);
const describeDb = hasDb ? describe : describe.skip;

describeDb("magic-link request + consume", () => {
  const runId = randomUUID();
  const studentEmail = `student-${runId}@test.local`;
  const facultyEmail = `faculty-${runId}@test.local`;
  const ip = `198.51.100.${(Math.floor(Math.random() * 254) + 1).toString()}`;
  const emails = [studentEmail, facultyEmail];

  const originalFacultyEnv = process.env.FACULTY_EMAILS;

  beforeAll(() => {
    process.env.FACULTY_EMAILS = facultyEmail;
    // Mail is sent via fetch to Resend; without RESEND_API_KEY the mailer
    // falls back to console.info and resolves successfully. Silence the log.
    vi.spyOn(console, "info").mockImplementation(() => {});
  });

  afterAll(async () => {
    process.env.FACULTY_EMAILS = originalFacultyEnv;
    for (const email of emails) {
      await db().delete(verificationTokens).where(eq(verificationTokens.email, email));
      await db().delete(magicLinkRequests).where(eq(magicLinkRequests.email, email));
      await db().delete(users).where(eq(users.email, email));
    }
    vi.restoreAllMocks();
  });

  async function captureEmittedToken(email: string): Promise<string> {
    // Intercept the generated raw token by replacing crypto.randomBytes just
    // for this request? Simpler: use the DB's token_hash and derive the raw
    // from the mailer via a spy. The mailer logs the URL; parse it out.
    const logs: string[] = [];
    const spy = vi.spyOn(console, "info").mockImplementation((...args) => {
      logs.push(args.map(String).join(" "));
    });
    await requestMagicLink({
      email,
      ipAddress: ip,
      baseUrl: "http://localhost:3000",
    });
    spy.mockRestore();
    const log = logs.join("\n");
    const match = log.match(/token=([^\s]+)/);
    if (!match || !match[1]) throw new Error(`no token found in log: ${log}`);
    return decodeURIComponent(match[1]);
  }

  it("creates a user with role=student on first consume (default allowlist)", async () => {
    const raw = await captureEmittedToken(studentEmail);
    const hash = hashMagicLinkToken(raw);

    const [row] = await db()
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.tokenHash, hash));
    expect(row?.email).toBe(studentEmail);
    expect(row?.consumedAt).toBeNull();

    const { user } = await consumeMagicLink(raw);
    expect(user.email).toBe(studentEmail);
    expect(user.role).toBe("student");

    const [consumed] = await db()
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.tokenHash, hash));
    expect(consumed?.consumedAt).not.toBeNull();
  });

  it("throws InvalidMagicLinkError when consumed twice", async () => {
    const raw = await captureEmittedToken(studentEmail);
    await consumeMagicLink(raw);
    await expect(consumeMagicLink(raw)).rejects.toBeInstanceOf(InvalidMagicLinkError);
  });

  it("assigns role=faculty when email is on the FACULTY_EMAILS allowlist", async () => {
    const raw = await captureEmittedToken(facultyEmail);
    const { user } = await consumeMagicLink(raw);
    expect(user.email).toBe(facultyEmail);
    expect(user.role).toBe("faculty");
  });

  it("rolls back the token consume when afterLoad throws", async () => {
    const raw = await captureEmittedToken(studentEmail);
    const hash = hashMagicLinkToken(raw);

    await expect(
      consumeMagicLink(raw, undefined, {
        afterLoad: async () => {
          throw new Error("boom: forced post-consume failure");
        },
      }),
    ).rejects.toThrow(/boom/);

    const [afterRollback] = await db()
      .select()
      .from(verificationTokens)
      .where(eq(verificationTokens.tokenHash, hash));
    expect(afterRollback?.consumedAt).toBeNull();

    // And the token is still usable on retry.
    const { user } = await consumeMagicLink(raw);
    expect(user.email).toBe(studentEmail);
  });

  it("rejects an unknown token", async () => {
    await expect(consumeMagicLink("nonexistent-token-xyz")).rejects.toMatchObject({
      reason: "unknown",
    });
  });

  it("rejects an expired token", async () => {
    const raw = await captureEmittedToken(studentEmail);
    const hash = hashMagicLinkToken(raw);
    await db()
      .update(verificationTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(
        and(eq(verificationTokens.tokenHash, hash)),
      );
    await expect(consumeMagicLink(raw)).rejects.toMatchObject({ reason: "expired" });
  });
});
