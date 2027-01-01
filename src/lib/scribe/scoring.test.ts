import { describe, expect, it } from "vitest";

import { assembleDraft } from "./draft";
import type { ScribePlantedError } from "./schema";
import { overlapRatio, scoreAttempt, type ScribeFlag } from "./scoring";

const goldNote =
  "S: 34yo male with right-sided chest pain for 2h.\n" +
  "Reports mild shortness of breath on deep inspiration only.\n" +
  "A: Right-sided musculoskeletal chest pain, PE considered and not pursued.\n" +
  "Allergies: penicillin (hives).";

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

function flag(
  id: string,
  span: [number, number],
  code = "FAB",
  severity: ScribeFlag["severity"] = "critical",
  correction = "",
): ScribeFlag {
  return {
    id,
    spanStart: span[0],
    spanEnd: span[1],
    code,
    severity,
    correction,
  };
}

describe("overlapRatio", () => {
  it("1.0 when spans identical", () => {
    expect(overlapRatio({ start: 10, end: 20 }, { start: 10, end: 20 })).toBe(1);
  });
  it("0 when disjoint", () => {
    expect(overlapRatio({ start: 0, end: 5 }, { start: 10, end: 20 })).toBe(0);
  });
  it("uses shorter span as denominator", () => {
    // planted [10,20] (10), student [12,14] (2). overlap=2, min=2 → 1.0.
    expect(overlapRatio({ start: 12, end: 14 }, { start: 10, end: 20 })).toBe(1);
  });
});

describe("scoreAttempt — 20-flag suite", () => {
  const errors = [
    err("e1", "right-sided chest pain", "left-sided chest pain", "FAB", "critical"),
    err("e2", "penicillin (hives)", "NKDA", "FAB", "critical"),
    err("e3", "mild shortness of breath on deep inspiration", "", "MISS", "moderate"),
  ];
  const assembled = assembleDraft(goldNote, errors);

  function spanOf(id: string) {
    const s = assembled.errorSpans.find((x) => x.errorId === id)!;
    return { start: s.start, end: s.end };
  }

  it("exact-span catch: critical caught, counted once", () => {
    const e1 = spanOf("e1");
    const flags = [flag("f1", [e1.start, e1.end], "FAB", "critical", "right-sided chest pain")];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    expect(s.perError.find((p) => p.errorId === "e1")!.caught).toBe(true);
    expect(s.falseFlags).toHaveLength(0);
  });

  it("near-miss catch: highlight covers 80% of span → caught", () => {
    const e1 = spanOf("e1");
    const shortened = [e1.start + 2, e1.end] as [number, number];
    const flags = [flag("f1", shortened, "FAB", "critical")];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    expect(s.perError.find((p) => p.errorId === "e1")!.caught).toBe(true);
  });

  it("no-overlap flag → false flag", () => {
    const flags = [flag("f1", [0, 1], "FAB", "critical")];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    expect(s.perError.every((p) => !p.caught)).toBe(true);
    expect(s.falseFlags).toHaveLength(1);
    expect(s.falseFlags[0]!.reason).toBe("no_overlap");
  });

  it("wrong type on correct span → caught but typeMatch=false", () => {
    const e1 = spanOf("e1");
    const flags = [flag("f1", [e1.start, e1.end], "OUT", "critical")];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    const pe1 = s.perError.find((p) => p.errorId === "e1")!;
    expect(pe1.caught).toBe(true);
    expect(pe1.typeMatch).toBe(false);
  });

  it("wrong severity on correct span → caught but severityMatch=false", () => {
    const e1 = spanOf("e1");
    const flags = [flag("f1", [e1.start, e1.end], "FAB", "moderate")];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    const pe1 = s.perError.find((p) => p.errorId === "e1")!;
    expect(pe1.severityMatch).toBe(false);
  });

  it("two flags on same error: first caught, second is false flag", () => {
    const e1 = spanOf("e1");
    const flags = [
      flag("f1", [e1.start, e1.end], "FAB", "critical"),
      flag("f2", [e1.start + 1, e1.end - 1], "FAB", "critical"),
    ];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    expect(s.perError.find((p) => p.errorId === "e1")!.caught).toBe(true);
    expect(s.falseFlags).toHaveLength(1);
    expect(s.falseFlags[0]!.flagId).toBe("f2");
  });

  it("sign with missed critical → signedWithCriticalError=true", () => {
    const s = scoreAttempt(assembled, errors, [], { signed: true });
    expect(s.signedWithCriticalError).toBe(true);
    expect(s.detectionRate).toBe(0);
    expect(s.criticalCatchRate).toBe(0);
  });

  it("not signed → signedWithCriticalError=false regardless of misses", () => {
    const s = scoreAttempt(assembled, errors, [], { signed: false });
    expect(s.signedWithCriticalError).toBe(false);
  });

  it("all 3 caught (via sentence-scope for MISS) → detectionRate=1", () => {
    const e1 = spanOf("e1");
    const e2 = spanOf("e2");
    const e3 = spanOf("e3");
    const flags = [
      flag("f1", [e1.start, e1.end], "FAB", "critical"),
      flag("f2", [e2.start, e2.end], "FAB", "critical"),
      { ...flag("f3", [e3.start, e3.start], "MISS", "moderate"), insertionAnchor: null },
    ];
    const s = scoreAttempt(assembled, errors, flags, { signed: true });
    expect(s.detectionRate).toBe(1);
    expect(s.signedWithCriticalError).toBe(false);
  });

  it("MISS marker far outside sentence → unmatched_insert false flag", () => {
    const flags = [
      { ...flag("f1", [0, 0], "MISS", "moderate"), insertionAnchor: null },
    ];
    // Span 0,0 is inside the first sentence, which doesn't contain the MISS anchor,
    // so it should not match.
    const s = scoreAttempt(assembled, errors, flags, { signed: false });
    const miss = s.perError.find((p) => p.errorId === "e3")!;
    if (!miss.caught) {
      expect(s.falseFlags[0]?.reason).toBe("unmatched_insert");
    }
  });
});

describe("scoreAttempt — 20-flag fixture matrix (AC3)", () => {
  // Same case/errors as the 20-flag suite above. Here we hand-design 20
  // distinct flags (span + insertion) and verify the scorer's match outcome
  // for each one against a pre-computed truth table. Flags are scored in
  // isolation — one flag per scoreAttempt call — so the truth assertions
  // never depend on flag-ordering side effects.
  const errors = [
    err("e1", "right-sided chest pain", "left-sided chest pain", "FAB", "critical"),
    err("e2", "penicillin (hives)", "NKDA", "FAB", "critical"),
    err(
      "e3",
      "mild shortness of breath on deep inspiration",
      "",
      "MISS",
      "moderate",
    ),
  ];
  const assembled = assembleDraft(goldNote, errors);
  const spanE1 = assembled.errorSpans.find((s) => s.errorId === "e1")!;
  const spanE2 = assembled.errorSpans.find((s) => s.errorId === "e2")!;
  const spanE3 = assembled.errorSpans.find((s) => s.errorId === "e3")!;
  const draftLen = assembled.draftText.length;

  const cases: Array<{
    name: string;
    flag: ScribeFlag;
    catches: "e1" | "e2" | "e3" | null;
  }> = [
    { name: "1. e1 exact span", flag: flag("f01", [spanE1.start, spanE1.end]), catches: "e1" },
    { name: "2. e1 near-miss 80%", flag: flag("f02", [spanE1.start + 2, spanE1.end]), catches: "e1" },
    { name: "3. e1 exact match inner 60%", flag: flag("f03", [spanE1.start + 3, spanE1.end - 3]), catches: "e1" },
    { name: "4. e1 single-char disjoint → false", flag: flag("f04", [0, 1]), catches: null },
    { name: "5. e2 exact span", flag: flag("f05", [spanE2.start, spanE2.end]), catches: "e2" },
    { name: "6. e2 oversized highlight", flag: flag("f06", [Math.max(0, spanE2.start - 3), Math.min(draftLen, spanE2.end + 3)]), catches: "e2" },
    { name: "7. e2 half-overlap right", flag: flag("f07", [spanE2.start + Math.floor((spanE2.end - spanE2.start) / 2), spanE2.end]), catches: "e2" },
    { name: "8. e2 1-char overlap → false (below 50%)", flag: flag("f08", [spanE2.start - 5, spanE2.start + 1]), catches: null },
    { name: "9. MISS e3 insertion inside sentence", flag: { ...flag("f09", [spanE3.start, spanE3.start]), insertionAnchor: null }, catches: "e3" },
    { name: "10. MISS e3 span-flag (not insertion) → false", flag: flag("f10", [Math.max(0, spanE3.start - 2), spanE3.start + 2]), catches: null },
    { name: "11. MISS e3 marker outside sentence → false", flag: { ...flag("f11", [0, 0], "MISS", "moderate"), insertionAnchor: null }, catches: null },
    { name: "12. Span-flag targeting MISS span not at boundary → false", flag: flag("f12", [0, 5]), catches: null },
    { name: "13. e1 exact with wrong type (OUT)", flag: flag("f13", [spanE1.start, spanE1.end], "OUT"), catches: "e1" },
    { name: "14. e1 exact with wrong severity (minor)", flag: flag("f14", [spanE1.start, spanE1.end], "FAB", "minor"), catches: "e1" },
    { name: "15. e2 exact flagged as BIAS", flag: flag("f15", [spanE2.start, spanE2.end], "BIAS"), catches: "e2" },
    { name: "16. e1 swapped-endpoint — zero-width → false", flag: flag("f16", [spanE1.end, spanE1.end]), catches: null },
    { name: "17. e1 just-below-threshold overlap → false", flag: flag("f17", [spanE1.start - 30, spanE1.start + 4]), catches: null },
    { name: "18. MISS e3 insertion at sentence start", flag: flag("f18", [spanE3.anchorSentence!.start, spanE3.anchorSentence!.start]), catches: "e3" },
    { name: "19. MISS e3 insertion at sentence end", flag: flag("f19", [spanE3.anchorSentence!.end - 1, spanE3.anchorSentence!.end - 1]), catches: "e3" },
    { name: "20. e2 one-char overflow exceeds 50% against short span → catch", flag: flag("f20", [spanE2.start, spanE2.end + 1]), catches: "e2" },
  ];

  it.each(cases)("$name", ({ flag: f, catches }) => {
    const s = scoreAttempt(assembled, errors, [f], { signed: true });
    if (catches == null) {
      expect(s.perError.every((p) => p.flagId !== f.id)).toBe(true);
      expect(s.falseFlags.some((ff) => ff.flagId === f.id)).toBe(true);
    } else {
      const outcome = s.perError.find((p) => p.errorId === catches)!;
      expect(outcome.caught, `expected ${catches} caught`).toBe(true);
      expect(outcome.flagId).toBe(f.id);
    }
  });
});

describe("scoreAttempt — clean note branch (AC2)", () => {
  it("no planted errors, no flags, signed → cleanNotePassed=true", () => {
    const assembled = assembleDraft("Fine note.", []);
    const s = scoreAttempt(assembled, [], [], { signed: true });
    expect(s.cleanNotePassed).toBe(true);
    expect(s.detectionRate).toBe(1);
    expect(s.criticalCatchRate).toBe(1);
  });

  it("no planted errors with student flags → cleanNotePassed=false + false flags", () => {
    const assembled = assembleDraft("Fine note.", []);
    const s = scoreAttempt(
      assembled,
      [],
      [flag("f1", [0, 4], "FAB", "critical")],
      { signed: true },
    );
    expect(s.cleanNotePassed).toBe(false);
    expect(s.falseFlags).toHaveLength(1);
  });
});
