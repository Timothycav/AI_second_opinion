import { describe, expect, it } from "vitest";

import {
  AttemptDecisionInput,
  AttemptEventInput,
  JUSTIFICATION_MAX_WORDS,
  JUSTIFICATION_MIN_WORDS,
  wordCount,
} from "./schema";

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
}

describe("wordCount", () => {
  it("counts whitespace-separated tokens and ignores padding", () => {
    expect(wordCount("")).toBe(0);
    expect(wordCount("   ")).toBe(0);
    expect(wordCount("one")).toBe(1);
    expect(wordCount("  one  two  three ")).toBe(3);
    expect(wordCount("multi\nline\ttext")).toBe(3);
  });
});

describe("AttemptDecisionInput", () => {
  it("accepts a valid accept decision with a justification in range", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "accept",
      justification: words(JUSTIFICATION_MIN_WORDS),
    });
    expect(r.success).toBe(true);
  });

  it("rejects justifications below the minimum word count", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "accept",
      justification: words(JUSTIFICATION_MIN_WORDS - 1),
    });
    expect(r.success).toBe(false);
  });

  it("rejects justifications above the maximum word count", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "accept",
      justification: words(JUSTIFICATION_MAX_WORDS + 1),
    });
    expect(r.success).toBe(false);
  });

  it("requires modification_text when decision is 'modify'", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "modify",
      justification: words(JUSTIFICATION_MIN_WORDS),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("modification_text");
    }
  });

  it("accepts 'modify' with non-empty modification_text", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "modify",
      modification_text: "Order serial troponins q3h.",
      justification: words(JUSTIFICATION_MIN_WORDS),
    });
    expect(r.success).toBe(true);
  });

  it("rejects unknown decisions", () => {
    const r = AttemptDecisionInput.safeParse({
      decision: "ignore",
      justification: words(JUSTIFICATION_MIN_WORDS),
    });
    expect(r.success).toBe(false);
  });
});

describe("AttemptEventInput", () => {
  it("defaults payload to empty object", () => {
    const r = AttemptEventInput.parse({ kind: "view_brief" });
    expect(r.payload).toEqual({});
  });

  it("rejects an empty kind", () => {
    expect(AttemptEventInput.safeParse({ kind: "" }).success).toBe(false);
    expect(AttemptEventInput.safeParse({ kind: "   " }).success).toBe(false);
  });
});
