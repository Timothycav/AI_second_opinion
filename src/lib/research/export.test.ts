import { describe, expect, it } from "vitest";

import { csvCell, formatRate, shortId } from "./export";

describe("export helpers", () => {
  it("shortId strips dashes and keeps 12 chars", () => {
    expect(shortId("11111111-2222-3333-4444-555555555555")).toBe("111111112222");
    expect(shortId("aa-bb")).toBe("aabb");
  });

  it("csvCell quotes cells containing commas / quotes / newlines", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('she said "hi"')).toBe('"she said ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
  });

  it("formatRate renders null as empty string and numbers as 4dp fractions", () => {
    expect(formatRate(null)).toBe("");
    expect(formatRate(0)).toBe("0.0000");
    expect(formatRate(1 / 3)).toBe("0.3333");
    expect(formatRate(1)).toBe("1.0000");
  });
});
