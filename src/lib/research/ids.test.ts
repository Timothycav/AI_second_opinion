import { describe, expect, it } from "vitest";

import {
  requireResearchIdSalt,
  researchId,
  ResearchIdSaltMissingError,
} from "./ids";

const SALT = "research-salt-at-least-32-chars-aaa";

describe("researchId", () => {
  it("produces the `R-` + 5 Crockford char format", () => {
    const id = researchId("11111111-2222-3333-4444-555555555555", SALT);
    expect(id).toMatch(/^R-[0-9A-HJKMNP-TV-Z]{5}$/);
  });

  it("is deterministic — same input gives same output", () => {
    const uid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    expect(researchId(uid, SALT)).toBe(researchId(uid, SALT));
  });

  it("changes when the salt rotates", () => {
    const uid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    expect(researchId(uid, SALT)).not.toBe(researchId(uid, `${SALT}-rotated`));
  });

  it("differs across different users", () => {
    const a = researchId("00000000-0000-0000-0000-000000000001", SALT);
    const b = researchId("00000000-0000-0000-0000-000000000002", SALT);
    expect(a).not.toBe(b);
  });

  it("throws on a missing salt (empty string)", () => {
    expect(() => researchId("u", "")).toThrow(ResearchIdSaltMissingError);
  });

  it("requireResearchIdSalt throws when env var is unset", () => {
    expect(() => requireResearchIdSalt({})).toThrow(ResearchIdSaltMissingError);
  });

  it("requireResearchIdSalt returns the set value", () => {
    expect(requireResearchIdSalt({ RESEARCH_ID_SALT: SALT })).toBe(SALT);
  });

  it("never emits confusable characters I/L/O/U", () => {
    // Crockford base32 excludes I, L, O, U to prevent read-aloud collisions.
    // Hammer a bunch of random UUIDs through the hash and assert the output
    // only uses the allowed alphabet.
    for (let i = 0; i < 200; i++) {
      const uid = `${i.toString(16).padStart(32, "0")}`.replace(
        /^(.{8})(.{4})(.{4})(.{4})(.{12})$/,
        "$1-$2-$3-$4-$5",
      );
      const id = researchId(uid, SALT);
      // Strip "R-" prefix, then assert alphabet.
      const body = id.slice(2);
      expect(body).toMatch(/^[0-9A-HJKMNP-TV-Z]{5}$/);
    }
  });
});
