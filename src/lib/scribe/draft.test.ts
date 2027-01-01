import { describe, expect, it } from "vitest";

import { assembleDraft } from "./draft";
import type { ScribePlantedError } from "./schema";

const goldNote = "S: 34yo male with right-sided chest pain.\nAllergies: penicillin (hives).";

function err(
  id: string,
  gold_text: string,
  error_text: string,
  code: ScribePlantedError["code"] = "FAB",
  severity: ScribePlantedError["severity"] = "critical",
): ScribePlantedError {
  return {
    id,
    gold_text,
    error_text,
    code,
    subtype: "x",
    severity,
    transcript_lines: [1],
    teaching_point: "tp",
  };
}

describe("assembleDraft — determinism", () => {
  it("returns identical bytes across 1000 runs (same input)", () => {
    const errors = [
      err("e1", "right-sided chest pain", "left-sided chest pain"),
      err("e2", "penicillin (hives)", "NKDA"),
    ];
    const first = assembleDraft(goldNote, errors);
    for (let i = 0; i < 1000; i += 1) {
      const next = assembleDraft(goldNote, errors);
      expect(next.draftText).toBe(first.draftText);
      expect(next.errorSpans).toEqual(first.errorSpans);
    }
  });
});

describe("assembleDraft — replace edits", () => {
  it("replaces a single span and records draft-coord span", () => {
    const errors = [err("e1", "right-sided chest pain", "left-sided chest pain")];
    const { draftText, errorSpans } = assembleDraft(goldNote, errors);
    expect(draftText).toContain("left-sided chest pain");
    expect(draftText).not.toContain("right-sided chest pain");
    expect(errorSpans).toHaveLength(1);
    const span = errorSpans[0]!;
    expect(span.kind).toBe("replace");
    expect(draftText.slice(span.start, span.end)).toBe("left-sided chest pain");
  });

  it("applies two non-overlapping edits left-to-right", () => {
    const errors = [
      err("e1", "right-sided chest pain", "left-sided chest pain"),
      err("e2", "penicillin (hives)", "NKDA"),
    ];
    const { draftText, errorSpans } = assembleDraft(goldNote, errors);
    expect(draftText).toContain("left-sided chest pain");
    expect(draftText).toContain("NKDA");
    const [s1, s2] = errorSpans;
    expect(draftText.slice(s1!.start, s1!.end)).toBe("left-sided chest pain");
    expect(draftText.slice(s2!.start, s2!.end)).toBe("NKDA");
    expect(s2!.start).toBeGreaterThan(s1!.end);
  });

  it("drops a replacement whose gold_text is not found", () => {
    const errors = [err("e1", "not present", "anything")];
    const { errorSpans } = assembleDraft(goldNote, errors);
    expect(errorSpans).toHaveLength(1);
    expect(errorSpans[0]!.dropped).toBe(true);
  });

  it("when two errors target overlapping gold spans, earlier wins and later is dropped", () => {
    const errors = [
      err("e1", "right-sided chest pain", "X"),
      err("e2", "chest pain", "Y"),
    ];
    const { draftText, errorSpans } = assembleDraft(goldNote, errors);
    expect(draftText).toContain("X");
    expect(draftText).not.toContain("Y");
    const e2 = errorSpans.find((s) => s.errorId === "e2")!;
    expect(e2.dropped).toBe(true);
  });
});

describe("assembleDraft — omission (MISS) edits", () => {
  it("removes the gold_text for MISS and records the sentence anchor", () => {
    const errors = [
      err("e3", "right-sided chest pain", "", "MISS", "moderate"),
    ];
    const { draftText, errorSpans } = assembleDraft(goldNote, errors);
    expect(draftText).not.toContain("right-sided chest pain");
    const span = errorSpans[0]!;
    expect(span.kind).toBe("insert");
    expect(span.start).toBe(span.end);
    expect(span.anchorSentence).not.toBeNull();
    const anchor = span.anchorSentence!;
    expect(anchor.start).toBeLessThanOrEqual(span.start);
    expect(anchor.end).toBeGreaterThanOrEqual(span.start);
  });
});
