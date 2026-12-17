import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Svix webhook verification implemented against the public spec, so we don't
 * have to carry the svix client as a dependency. Resend's inbound webhooks
 * (AIS-40) use this scheme, as do most svix-backed providers.
 *
 * Signed message = `${svixId}.${svixTimestamp}.${rawBody}`
 * Signature     = base64(hmac-sha256(secretBytes, signedMessage))
 * Header        = `v1,<sig> [v1,<sig> ...]` (multiple sigs allowed during secret rotation)
 *
 * The `whsec_` prefix is stripped before the remaining chars are base64-decoded
 * to produce the HMAC key bytes.
 */

export type SvixHeaders = {
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
};

export type SvixVerifyResult =
  | { ok: true }
  | { ok: false; reason: string };

export type SvixVerifyOptions = {
  rawBody: string;
  headers: SvixHeaders;
  signingSecret: string;
  // Reject messages older than this many seconds. Defaults to 5 min (svix default).
  toleranceSec?: number;
  // Override for testability.
  now?: () => number;
};

const DEFAULT_TOLERANCE_SEC = 5 * 60;

export function readSvixHeaders(
  getHeader: (name: string) => string | null | undefined,
): SvixHeaders {
  return {
    svixId: getHeader("svix-id") ?? null,
    svixTimestamp: getHeader("svix-timestamp") ?? null,
    svixSignature: getHeader("svix-signature") ?? null,
  };
}

export function verifySvixSignature(opts: SvixVerifyOptions): SvixVerifyResult {
  const { rawBody, headers, signingSecret } = opts;
  const tolerance = opts.toleranceSec ?? DEFAULT_TOLERANCE_SEC;
  const nowFn = opts.now ?? Date.now;
  const now = nowFn() / 1000;

  if (!headers.svixId || !headers.svixTimestamp || !headers.svixSignature) {
    return { ok: false, reason: "missing svix-id/timestamp/signature headers" };
  }

  const ts = Number.parseInt(headers.svixTimestamp, 10);
  if (!Number.isFinite(ts)) {
    return { ok: false, reason: "invalid svix-timestamp" };
  }
  if (Math.abs(now - ts) > tolerance) {
    return { ok: false, reason: "timestamp outside tolerance window" };
  }

  const secretB64 = signingSecret.startsWith("whsec_")
    ? signingSecret.slice("whsec_".length)
    : signingSecret;
  let keyBytes: Buffer;
  try {
    keyBytes = Buffer.from(secretB64, "base64");
    if (keyBytes.length === 0) {
      return { ok: false, reason: "signing secret decoded to empty bytes" };
    }
  } catch {
    return { ok: false, reason: "signing secret is not valid base64" };
  }

  const toSign = `${headers.svixId}.${headers.svixTimestamp}.${rawBody}`;
  const expected = createHmac("sha256", keyBytes).update(toSign).digest("base64");
  const expectedBuf = Buffer.from(expected, "base64");

  // Header is a space-separated list of `v1,<sig>` pairs (or `v1a,...` etc).
  // We match any v1 candidate in constant time.
  const parts = headers.svixSignature.split(" ");
  for (const part of parts) {
    const [version, candidate] = part.split(",", 2);
    if (version !== "v1" || !candidate) continue;
    let candidateBuf: Buffer;
    try {
      candidateBuf = Buffer.from(candidate, "base64");
    } catch {
      continue;
    }
    if (candidateBuf.length !== expectedBuf.length) continue;
    if (timingSafeEqual(candidateBuf, expectedBuf)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "no matching v1 signature" };
}
