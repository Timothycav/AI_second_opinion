import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import type { UserRole } from "@/db/schema";

const SessionPayloadSchema = z.object({
  sid: z.string().uuid(),
  uid: z.string().uuid(),
  role: z.enum(["student", "faculty"]),
  exp: z.number().int().positive(),
  // AIS-85: additive researcher flag. Optional on decode so legacy cookies
  // issued before this field existed still parse — missing is treated as
  // `false` on read.
  isResearcher: z.boolean().optional(),
});

export type SessionPayload = {
  sid: string;
  uid: string;
  role: UserRole;
  exp: number;
  /** Faculty-with-research flag. Undefined on legacy cookies; treat as false. */
  isResearcher?: boolean;
};

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function encodeSessionCookie(session: SessionPayload, secret: string): string {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const sig = sign(payload, secret);
  return `${payload}.${sig}`;
}

export function decodeSessionCookie(
  cookie: string | undefined,
  secret: string,
  now: number = Math.floor(Date.now() / 1000),
): SessionPayload | null {
  if (!cookie) return null;
  const parts = cookie.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expected = sign(payload, secret);
  let expectedBuf: Buffer;
  let sigBuf: Buffer;
  try {
    expectedBuf = Buffer.from(expected, "base64url");
    sigBuf = Buffer.from(sig, "base64url");
  } catch {
    return null;
  }
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!timingSafeEqual(sigBuf, expectedBuf)) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
  const result = SessionPayloadSchema.safeParse(parsed);
  if (!result.success) return null;
  if (result.data.exp <= now) return null;
  return result.data;
}
