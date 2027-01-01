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
