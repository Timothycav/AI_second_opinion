import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";

import { verifySvixSignature } from "./svix-verify";

function makeSigned(opts: {
  body: string;
  secret: string;
  svixId?: string;
  timestampSec?: number;
}) {
  const svixId = opts.svixId ?? "msg_test";
  const ts = opts.timestampSec ?? Math.floor(Date.now() / 1000);
  const secretB64 = opts.secret.startsWith("whsec_")
    ? opts.secret.slice("whsec_".length)
    : opts.secret;
  const key = Buffer.from(secretB64, "base64");
  const sig = createHmac("sha256", key)
    .update(`${svixId}.${ts}.${opts.body}`)
    .digest("base64");
  return {
    svixId,
    svixTimestamp: String(ts),
    svixSignature: `v1,${sig}`,
  };
}

const SECRET = `whsec_${randomBytes(24).toString("base64")}`;

describe("verifySvixSignature", () => {
  it("accepts a correctly signed webhook", () => {
    const body = JSON.stringify({ type: "email.received", data: { id: "abc" } });
    const headers = makeSigned({ body, secret: SECRET });
    const result = verifySvixSignature({
      rawBody: body,
      headers,
      signingSecret: SECRET,
    });
    expect(result.ok).toBe(true);
  });

  it("rejects when the body is tampered after signing", () => {
    const body = JSON.stringify({ hello: "world" });
    const headers = makeSigned({ body, secret: SECRET });
    const result = verifySvixSignature({
      rawBody: body + "tampered",
      headers,
      signingSecret: SECRET,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects when timestamp is outside the tolerance window", () => {
    const body = "{}";
    const headers = makeSigned({
      body,
      secret: SECRET,
      timestampSec: Math.floor(Date.now() / 1000) - 10 * 60,
    });
    const result = verifySvixSignature({
      rawBody: body,
      headers,
      signingSecret: SECRET,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.reason).toContain("tolerance");
  });

  it("rejects when the secret is wrong", () => {
    const body = "{}";
    const headers = makeSigned({ body, secret: SECRET });
    const result = verifySvixSignature({
      rawBody: body,
      headers,
      signingSecret: `whsec_${randomBytes(24).toString("base64")}`,
    });
    expect(result.ok).toBe(false);
  });

  it("rejects when headers are missing", () => {
    const result = verifySvixSignature({
      rawBody: "{}",
      headers: { svixId: null, svixTimestamp: null, svixSignature: null },
      signingSecret: SECRET,
    });
    expect(result.ok).toBe(false);
  });

  it("accepts a signature in a multi-value header (rotation)", () => {
    const body = "payload";
    const good = makeSigned({ body, secret: SECRET });
    const mixedHeader = `v1,bogus ${good.svixSignature}`;
    const result = verifySvixSignature({
      rawBody: body,
      headers: { ...good, svixSignature: mixedHeader },
      signingSecret: SECRET,
    });
    expect(result.ok).toBe(true);
  });
});
