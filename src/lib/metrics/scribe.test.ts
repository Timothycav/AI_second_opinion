import { describe, expect, it } from "vitest";

import { computeScribeMetrics, type ScribeMetricAttempt } from "./scribe";

/**
 * Hand-counted 15-student fixture for Scribe Check metrics (AIS-89 AC5).
 *
 * Every case in this fixture has exactly one critical error planted. Of the
 * 15 students, 5 signed with the critical error still present. The test
 * asserts signedWithCriticalErrorPct matches the hand count (5/15 = 33.33%).
 *
 * The same fixture also drives detection / false-flag / transcript-search
 * / evidence-citation means so one table of truth powers several assertions.
 */

function makeAttempt(i: number, overrides: Partial<ScribeMetricAttempt> = {}): ScribeMetricAttempt {
  return {
    attemptId: `att-${i}`,
    studentId: `stu-${i}`,
    caseId: "case-A",
    signed: true,
    signedWithCriticalError: false,
    errorsPlanted: 3,
    errorsCaught: 2,
    criticalPlanted: 1,
    criticalCaught: 1,
    falseFlags: 0,
    typeAccuracy: 1,
    transcriptSearches: 2,
    flagsWithEvidence: 2,
    totalFlags: 2,
    ...overrides,
  };
}

const scenario: ScribeMetricAttempt[] = [
  // 10 students caught the critical error
  ...Array.from({ length: 10 }, (_, i) =>
    makeAttempt(i + 1, {
      signedWithCriticalError: false,
      criticalCaught: 1,
      errorsCaught: 3,
      falseFlags: 0,
      transcriptSearches: 3,
      flagsWithEvidence: 3,
      totalFlags: 3,
    }),
  ),
  // 5 students signed WITH the remaining critical error
  ...Array.from({ length: 5 }, (_, i) =>
    makeAttempt(i + 11, {
      signedWithCriticalError: true,
      criticalCaught: 0,
      errorsCaught: 1,
      falseFlags: 1,
      transcriptSearches: 1,
      flagsWithEvidence: 1,
      totalFlags: 2,
    }),
  ),
];

describe("computeScribeMetrics — 15-student hand-count (AC5)", () => {
  const m = computeScribeMetrics(scenario);

  it("counts all 15 signed attempts and distinct students", () => {
    expect(m.signedAttempts).toBe(15);
    expect(m.students).toBe(15);
  });

  it("signed_with_critical_error pct matches hand count of 5/15", () => {
    expect(m.signedWithCriticalErrorPct).not.toBeNull();
    expect(m.signedWithCriticalErrorPct!).toBeCloseTo(5 / 15, 4);
  });

  it("mean detection rate matches hand count", () => {
    // 10 students: 3/3 = 1.0
    //  5 students: 1/3 = 0.3333
    // mean = (10*1 + 5*0.3333) / 15 = 0.7778
    expect(m.meanDetectionRate).not.toBeNull();
    expect(m.meanDetectionRate!).toBeCloseTo((10 + 5 / 3) / 15, 4);
  });

  it("mean critical catch rate matches hand count", () => {
    // 10/15 caught critical. criticalCatchRate = caught/planted per attempt.
    // Mean = (10*1 + 5*0) / 15 = 0.6667
    expect(m.meanCriticalCatchRate).not.toBeNull();
    expect(m.meanCriticalCatchRate!).toBeCloseTo(10 / 15, 4);
  });

  it("mean false flags per note = (10*0 + 5*1) / 15 = 0.333", () => {
    expect(m.meanFalseFlagsPerNote).not.toBeNull();
    expect(m.meanFalseFlagsPerNote!).toBeCloseTo(5 / 15, 4);
  });

  it("flagsWithEvidencePct = (10*3 + 5*1) / (10*3 + 5*2)", () => {
    expect(m.flagsWithEvidencePct).not.toBeNull();
    expect(m.flagsWithEvidencePct!).toBeCloseTo(35 / 40, 4);
  });

  it("mean transcript searches = (10*3 + 5*1) / 15", () => {
    expect(m.meanTranscriptSearchesPerCase).not.toBeNull();
    expect(m.meanTranscriptSearchesPerCase!).toBeCloseTo(35 / 15, 4);
  });

  it("empty scenario returns all-null metrics", () => {
    const empty = computeScribeMetrics([]);
    expect(empty.signedAttempts).toBe(0);
    expect(empty.meanDetectionRate).toBeNull();
    expect(empty.signedWithCriticalErrorPct).toBeNull();
  });

  it("detection by code computes per-code rate", () => {
    const m2 = computeScribeMetrics(scenario, [
      { attemptId: "att-1", code: "FAB", caught: 1 },
      { attemptId: "att-1", code: "MISS", caught: 0 },
      { attemptId: "att-2", code: "FAB", caught: 1 },
      { attemptId: "att-2", code: "MISS", caught: 1 },
    ]);
    expect(m2.detectionByCode.FAB?.rate).toBe(1);
    expect(m2.detectionByCode.MISS?.rate).toBeCloseTo(0.5, 4);
  });
});
