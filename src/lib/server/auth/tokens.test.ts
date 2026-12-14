import { describe, expect, it } from "vitest";

import { generateMagicLinkToken, hashMagicLinkToken } from "./tokens";

describe("magic-link tokens", () => {
  it("generates a raw/hash pair where the hash matches recomputing", () => {
    const { raw, hash } = generateMagicLinkToken();
    expect(hash).toBe(hashMagicLinkToken(raw));
  });

  it("generates high-entropy opaque tokens", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 100; i++) {
      const { raw } = generateMagicLinkToken();
      expect(raw.length).toBeGreaterThanOrEqual(32);
      expect(raw).toMatch(/^[A-Za-z0-9_-]+$/);
      seen.add(raw);
    }
    expect(seen.size).toBe(100);
  });

  it("produces a 64-char hex SHA-256 hash", () => {
    const { hash } = generateMagicLinkToken();
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
  });
});
