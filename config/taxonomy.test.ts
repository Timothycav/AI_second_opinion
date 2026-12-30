import { describe, expect, it } from "vitest";

import {
  TAXONOMY_ENTRIES,
  TAXONOMY_PUBLISHED,
  TAXONOMY_VERSION,
  TAXONOMY_VERSION_HISTORY,
  cite,
} from "./taxonomy";

describe("taxonomy config", () => {
  it("has exactly 7 entries: 6 failure modes + NONE control", () => {
    expect(TAXONOMY_ENTRIES).toHaveLength(7);
    const codes = TAXONOMY_ENTRIES.map((e) => e.code);
    expect(codes).toEqual(["FAB", "OUT", "BIAS", "POP", "MISS", "ANCH", "NONE"]);
  });

  it("has a non-empty name, definition and check line on every entry", () => {
    for (const entry of TAXONOMY_ENTRIES) {
      expect(entry.name.length).toBeGreaterThan(0);
      expect(entry.definition.length).toBeGreaterThan(0);
      expect(entry.check.length).toBeGreaterThan(0);
    }
  });

  it("publishes version 1.0 on December 28, 2026", () => {
    expect(TAXONOMY_VERSION).toBe("1.0");
    expect(TAXONOMY_PUBLISHED).toBe("December 28, 2026");
  });

  it("version history includes the 1.0 initial publication with the fixed date", () => {
    const v1 = TAXONOMY_VERSION_HISTORY.find((e) => e.version === "1.0");
    expect(v1).toBeDefined();
    expect(v1!.date).toBe("December 28, 2026");
  });

  it("does not have duplicate versions (append-only invariant)", () => {
    const versions = TAXONOMY_VERSION_HISTORY.map((e) => e.version);
    expect(new Set(versions).size).toBe(versions.length);
  });

  it("cite() uses the authored author + version and appends the given URL", () => {
    const line = cite("https://example.com/taxonomy");
    expect(line).toContain("Cavinder, T.");
    expect(line).toContain("(2026)");
    expect(line).toContain("Version 1.0");
    expect(line).toContain("https://example.com/taxonomy");
  });
});
