import { createHmac } from "node:crypto";

import { describe, expect, it } from "vitest";

import { decodeSessionCookie, encodeSessionCookie, type SessionPayload } from "./cookies";

const SECRET = "test-secret-at-least-32-chars-aaaa";

const payload: SessionPayload = {
  sid: "11111111-1111-1111-1111-111111111111",
  uid: "22222222-2222-2222-2222-222222222222",
  role: "student",
  exp: Math.floor(Date.now() / 1000) + 3600,
};

describe("session cookie", () => {
  it("round-trips a valid payload", () => {
    const cookie = encodeSessionCookie(payload, SECRET);
    expect(decodeSessionCookie(cookie, SECRET)).toEqual(payload);
  });

  it("rejects a tampered payload", () => {
    const cookie = encodeSessionCookie(payload, SECRET);
    const [p, sig] = cookie.split(".");
    // Flip a byte in the payload portion.
    const tampered = `${p!.slice(0, -1)}X.${sig}`;
    expect(decodeSessionCookie(tampered, SECRET)).toBeNull();
  });

  it("rejects a tampered signature", () => {
    const cookie = encodeSessionCookie(payload, SECRET);
    const [p, sig] = cookie.split(".");
    // Flip a char in the middle of the signature. The final base64url char of
    // a 43-char SHA-256 sig only carries 4 significant bits, so tampering it
    // collides ~1/16 of the time; middle chars carry 6 bits and always decode
    // to a different byte.
    const mid = Math.floor(sig!.length / 2);
    const swap = sig![mid] === "A" ? "B" : "A";
    const tampered = `${p}.${sig!.slice(0, mid)}${swap}${sig!.slice(mid + 1)}`;
    expect(decodeSessionCookie(tampered, SECRET)).toBeNull();
  });

  it("rejects cookies signed with a different secret", () => {
    const cookie = encodeSessionCookie(payload, SECRET);
    expect(decodeSessionCookie(cookie, "different-secret-also-32-chars-x")).toBeNull();
  });

  it("rejects an expired payload", () => {
    const expired: SessionPayload = { ...payload, exp: Math.floor(Date.now() / 1000) - 10 };
    const cookie = encodeSessionCookie(expired, SECRET);
    expect(decodeSessionCookie(cookie, SECRET)).toBeNull();
  });

  it("rejects obviously malformed cookies", () => {
    expect(decodeSessionCookie(undefined, SECRET)).toBeNull();
    expect(decodeSessionCookie("", SECRET)).toBeNull();
    expect(decodeSessionCookie("no-dot", SECRET)).toBeNull();
    expect(decodeSessionCookie("not.json.payload", SECRET)).toBeNull();
  });

  it("rejects payloads whose role is outside the enum", () => {
    const bogus = Buffer.from(
      JSON.stringify({ ...payload, role: "admin" }),
    ).toString("base64url");
    // Build a valid signature for the bogus payload so only schema validation
    // can reject it.
    const sig = createHmac("sha256", SECRET).update(bogus).digest("base64url");
    const cookie = `${bogus}.${sig}`;
    expect(decodeSessionCookie(cookie, SECRET)).toBeNull();
  });

  it("round-trips the isResearcher flag", () => {
    const withFlag: SessionPayload = { ...payload, isResearcher: true };
    const cookie = encodeSessionCookie(withFlag, SECRET);
    expect(decodeSessionCookie(cookie, SECRET)).toEqual(withFlag);
  });

  it("accepts legacy cookies without isResearcher (AIS-85 backwards-compat)", () => {
    // Build a cookie the way the pre-AIS-85 code did — no isResearcher field.
    // Decoding must succeed; isResearcher just stays undefined.
    const legacy = Buffer.from(
      JSON.stringify({
        sid: payload.sid,
        uid: payload.uid,
        role: payload.role,
        exp: payload.exp,
      }),
    ).toString("base64url");
    const sig = createHmac("sha256", SECRET).update(legacy).digest("base64url");
    const cookie = `${legacy}.${sig}`;
    const decoded = decodeSessionCookie(cookie, SECRET);
    expect(decoded).not.toBeNull();
    expect(decoded!.isResearcher).toBeUndefined();
    expect(decoded!.role).toBe("student");
  });
});
