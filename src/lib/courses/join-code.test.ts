import { describe, expect, it } from "vitest";

import { generateJoinCode, isValidJoinCode, normalizeJoinCode } from "./join-code";

describe("join-code", () => {
  it("generates codes of the fixed length using the safe alphabet", () => {
    for (let i = 0; i < 50; i++) {
      const code = generateJoinCode();
      expect(code).toHaveLength(6);
      expect(isValidJoinCode(code)).toBe(true);
      expect(code).not.toMatch(/[01OIL]/);
    }
  });

  it("validates alphabet strictly", () => {
    expect(isValidJoinCode("ABCDEF")).toBe(true);
    expect(isValidJoinCode("ABCDE")).toBe(false);
    expect(isValidJoinCode("ABCDEFG")).toBe(false);
    expect(isValidJoinCode("ABCDE0")).toBe(false);
    expect(isValidJoinCode("ABCDEO")).toBe(false);
    expect(isValidJoinCode("abcdef")).toBe(false);
  });

  it("normalizes user input conservatively", () => {
    expect(normalizeJoinCode(" ab-cd ef ")).toBe("ABCDEF");
    expect(normalizeJoinCode("ab0def")).toBe("AB0DEF");
    expect(normalizeJoinCode("abO1Idef")).toBe("AB011DEF");
  });
});
