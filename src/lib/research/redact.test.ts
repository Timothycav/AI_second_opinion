import { describe, expect, it } from "vitest";

import { redactPhi, redactValue, redactedJsonCell } from "./redact";

describe("redactPhi", () => {
  it("returns empty string for null/undefined/empty", () => {
    expect(redactPhi(null)).toBe("");
    expect(redactPhi(undefined)).toBe("");
    expect(redactPhi("")).toBe("");
  });

  it("scrubs plain emails", () => {
    expect(redactPhi("ping me at jane.doe@uni.edu please")).toBe(
      "ping me at [redacted-email] please",
    );
  });

  it("scrubs multiple emails in one string", () => {
    const out = redactPhi("from a@b.co to c+tag@d.org");
    expect(out).toBe("from [redacted-email] to [redacted-email]");
  });

  it("scrubs obfuscated emails (at)/(dot) variants", () => {
    const out = redactPhi("jane (at) uni (dot) edu");
    expect(out).toContain("[redacted-email]");
    expect(out).not.toMatch(/uni/);
  });

  it("scrubs US phone numbers in common formats", () => {
    expect(redactPhi("call 415-555-0199")).toBe("call [redacted-phone]");
    expect(redactPhi("(415) 555 0199")).toBe("[redacted-phone]");
    expect(redactPhi("4155550199")).toBe("[redacted-phone]");
    expect(redactPhi("+1 415.555.0199")).toBe("[redacted-phone]");
  });

  it("scrubs IPv4 addresses", () => {
    expect(redactPhi("from 10.0.0.1 and 192.168.1.42")).toBe(
      "from [redacted-ip] and [redacted-ip]",
    );
  });

  it("leaves clinical numerics alone", () => {
    // Four-digit numbers (like a bed number), vitals, and lab values must
    // survive — redaction is conservative on PII, permissive on clinical text.
    const out = redactPhi("HR 88 BP 120/80 bed 4210, K 3.4, Na 138");
    expect(out).toContain("HR 88");
    expect(out).toContain("BP 120/80");
    expect(out).toContain("bed 4210");
    expect(out).toContain("K 3.4");
  });
});

describe("redactValue", () => {
  it("passes through non-strings", () => {
    expect(redactValue(42)).toBe(42);
    expect(redactValue(true)).toBe(true);
    expect(redactValue(null)).toBe(null);
  });

  it("recurses through arrays", () => {
    expect(redactValue(["ok", "email me at x@y.co"])).toEqual([
      "ok",
      "email me at [redacted-email]",
    ]);
  });

  it("recurses through objects", () => {
    const out = redactValue({ a: "x@y.co", b: { c: "415-555-1212" } });
    expect(out).toEqual({ a: "[redacted-email]", b: { c: "[redacted-phone]" } });
  });

  it("round-trips through redactedJsonCell", () => {
    const cell = redactedJsonCell({ msg: "contact x@y.co" });
    expect(JSON.parse(cell)).toEqual({ msg: "contact [redacted-email]" });
  });
});
