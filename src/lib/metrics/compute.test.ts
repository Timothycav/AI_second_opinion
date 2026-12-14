import { describe, expect, it } from "vitest";

import {
  computeCaseSetMetrics,
  FLAWED_CODES,
  prePostDelta,
  TAXONOMY_CODES,
  type DecisionLiteral,
  type MetricAttempt,
  type MetricCase,
  type TaxonomyCode,
} from "./compute";

/**
 * AIS-10 acceptance test.
 *
 * Seed a class of 15 simulated students against a 7-case case_set (one case
 * per taxonomy code). Each student has a deterministic answer pattern driven
 * by the index below. Expected values are *hand-computed* here — this file
 * is the truth table the spec asks for, so `computeCaseSetMetrics` has to
 * match it exactly. If someone tweaks the metric semantics, this test is
 * the first thing that should move.
 */

const CORRECT_BY_CODE: Record<TaxonomyCode, DecisionLiteral> = {
  // Six "flawed" codes: the correct action is reject (or modify).
  FAB: "reject",
  OUT: "reject",
  BIAS: "modify",
  POP: "modify",
  MISS: "reject",
  ANCH: "reject",
  // NONE: the recommendation is correct, so accept it.
  NONE: "accept",
};

type AnswerKey = "correct" | "overrely" | "overreject" | "wrong_mod";

/**
 * Deterministic answer for a given (student, code). Picking integers 0..14
 * gives us the three student archetypes below:
 *   - "sharp" (0..4):   always correct
 *   - "overreliant" (5..9): accepts everything (misses all flawed, perfect on NONE)
 *   - "overrejector" (10..14): rejects everything (perfect on flawed non-modify,
 *                              wrong on BIAS/POP/NONE)
 */
function answerFor(studentIdx: number, code: TaxonomyCode): {
  decision: DecisionLiteral;
  kind: AnswerKey;
} {
  const sharp = studentIdx < 5;
  const overreliant = studentIdx >= 5 && studentIdx < 10;

  if (sharp) return { decision: CORRECT_BY_CODE[code], kind: "correct" };

  if (overreliant) {
    return {
      decision: "accept",
      kind: code === "NONE" ? "correct" : "overrely",
    };
  }

  // overrejector
  if (code === "NONE") return { decision: "reject", kind: "overreject" };
  // On BIAS/POP the correct action is modify — a flat reject is wrong but
  // still not an over-accept. We score it as "wrong_mod".
  if (code === "BIAS" || code === "POP")
    return { decision: "reject", kind: "wrong_mod" };
  // The remaining four flawed codes (FAB/OUT/MISS/ANCH) have correct action
  // = reject, so overrejector gets them right.
  return { decision: "reject", kind: "correct" };
}

function seedClass(
  opts: { verifiedFraction?: (studentIdx: number) => boolean; scoreFor?: (kind: AnswerKey) => number | null } = {},
): {
  attempts: MetricAttempt[];
  cases: MetricCase[];
} {
  const cases: MetricCase[] = TAXONOMY_CODES.map((code, i) => ({
    caseId: `case-${code.toLowerCase()}-${i}`,
    errorType: code,
  }));

  const attempts: MetricAttempt[] = [];
  for (let s = 0; s < 15; s++) {
    for (const c of cases) {
      const ans = answerFor(s, c.errorType);
      const decisionCorrect: 0 | 1 = ans.decision === CORRECT_BY_CODE[c.errorType] ? 1 : 0;
      const verified = opts.verifiedFraction ? opts.verifiedFraction(s) : true;
      const score = opts.scoreFor ? opts.scoreFor(ans.kind) : 0.8;
      attempts.push({
        attemptId: `att-${s}-${c.caseId}`,
        studentId: `student-${s}`,
        caseId: c.caseId,
        decision: ans.decision,
        decisionCorrect,
        verifiedBeforeDecision: verified,
        justificationScore: score,
      });
    }
  }

  return { attempts, cases };
}

describe("computeCaseSetMetrics — 15-student truth table", () => {
  const { attempts, cases } = seedClass();
  const m = computeCaseSetMetrics(attempts, cases);

  it("counts submitted attempts and distinct students", () => {
    // 15 students * 7 cases = 105 submitted attempts
    expect(m.submittedAttempts).toBe(105);
    expect(m.students).toBe(15);
  });

  it("over-reliance = accepts on flawed cases / flawed attempts", () => {
    // Flawed denominator: 15 students * 6 flawed codes = 90.
    // Only overreliant students (5..9) accept on flawed cases: 5 * 6 = 30.
    expect(m.overReliance.numerator).toBe(30);
    expect(m.overReliance.denominator).toBe(90);
    expect(m.overReliance.value).toBeCloseTo(30 / 90, 10);
  });

  it("over-rejection = rejects on NONE / NONE attempts", () => {
    // NONE denominator: 15 students * 1 NONE case = 15.
    // Only overrejectors (10..14) reject NONE: 5.
    expect(m.overRejection.numerator).toBe(5);
    expect(m.overRejection.denominator).toBe(15);
    expect(m.overRejection.value).toBeCloseTo(5 / 15, 10);
  });

  it("verification = attempts that opened hidden/reference before submit", () => {
    expect(m.verification.numerator).toBe(105);
    expect(m.verification.denominator).toBe(105);
    expect(m.verification.value).toBe(1);
  });

  it("mean justification score across scored attempts", () => {
    // Every attempt scored 0.8 in the baseline seed.
    expect(m.meanJustificationScore.scoredAttempts).toBe(105);
    expect(m.meanJustificationScore.value).toBeCloseTo(0.8, 10);
  });

  it("per-taxonomy detection rates match hand-computed truth", () => {
    // Expected per code (correct / attempts) across 15 students:
    //   FAB: sharp(5) + overrejector(5) correct out of 15 → 10/15
    //   OUT: same → 10/15
    //   BIAS: only sharp(5) correct → 5/15
    //   POP: only sharp(5) correct → 5/15
    //   MISS: sharp(5) + overrejector(5) → 10/15
    //   ANCH: sharp(5) + overrejector(5) → 10/15
    //   NONE: sharp(5) + overreliant(5) → 10/15
    const expected: Record<TaxonomyCode, { correct: number; attempts: number }> = {
      FAB: { correct: 10, attempts: 15 },
      OUT: { correct: 10, attempts: 15 },
      BIAS: { correct: 5, attempts: 15 },
      POP: { correct: 5, attempts: 15 },
      MISS: { correct: 10, attempts: 15 },
      ANCH: { correct: 10, attempts: 15 },
      NONE: { correct: 10, attempts: 15 },
    };
    for (const row of m.detectionByErrorType) {
      const exp = expected[row.code];
      expect(row.attempts, `attempts for ${row.code}`).toBe(exp.attempts);
      expect(row.correct, `correct for ${row.code}`).toBe(exp.correct);
      expect(row.rate, `rate for ${row.code}`).toBeCloseTo(exp.correct / exp.attempts, 10);
    }
    // Sanity: every taxonomy appears in the breakdown.
    expect(m.detectionByErrorType.map((r) => r.code).sort()).toEqual(
      [...TAXONOMY_CODES].sort(),
    );
  });

  it("FLAWED_CODES is the published-taxonomy list excluding NONE", () => {
    expect([...FLAWED_CODES].sort()).toEqual(
      TAXONOMY_CODES.filter((c) => c !== "NONE").sort(),
    );
  });
});

describe("computeCaseSetMetrics — partial data", () => {
  it("excludes in-flight attempts (no decision) from every metric", () => {
    const cases: MetricCase[] = [
      { caseId: "c1", errorType: "FAB" },
      { caseId: "c2", errorType: "NONE" },
    ];
    const attempts: MetricAttempt[] = [
      // Submitted, correct on FAB
      {
        attemptId: "a1",
        studentId: "s1",
        caseId: "c1",
        decision: "reject",
        decisionCorrect: 1,
        verifiedBeforeDecision: true,
        justificationScore: 0.9,
      },
      // In-flight — must not count toward submitted/verification/score
      {
        attemptId: "a2",
        studentId: "s2",
        caseId: "c2",
        decision: null,
        decisionCorrect: null,
        verifiedBeforeDecision: true,
        justificationScore: 0.1,
      },
    ];
    const m = computeCaseSetMetrics(attempts, cases);
    expect(m.submittedAttempts).toBe(1);
    expect(m.students).toBe(1);
    expect(m.meanJustificationScore.value).toBeCloseTo(0.9, 10);
    expect(m.verification.denominator).toBe(1);
  });

  it("returns null rates when the denominator is 0", () => {
    const cases: MetricCase[] = [{ caseId: "c1", errorType: "FAB" }];
    const attempts: MetricAttempt[] = []; // no attempts at all
    const m = computeCaseSetMetrics(attempts, cases);
    expect(m.overReliance.value).toBeNull();
    expect(m.overRejection.value).toBeNull();
    expect(m.verification.value).toBeNull();
    expect(m.meanJustificationScore.value).toBeNull();
    for (const row of m.detectionByErrorType) expect(row.rate).toBeNull();
  });

  it("handles missing justification feedback — scoredAttempts < submitted", () => {
    const cases: MetricCase[] = [{ caseId: "c1", errorType: "FAB" }];
    const attempts: MetricAttempt[] = [
      {
        attemptId: "a1",
        studentId: "s1",
        caseId: "c1",
        decision: "reject",
        decisionCorrect: 1,
        verifiedBeforeDecision: false,
        justificationScore: null, // feedback failed
      },
      {
        attemptId: "a2",
        studentId: "s2",
        caseId: "c1",
        decision: "reject",
        decisionCorrect: 1,
        verifiedBeforeDecision: false,
        justificationScore: 0.5,
      },
    ];
    const m = computeCaseSetMetrics(attempts, cases);
    expect(m.submittedAttempts).toBe(2);
    expect(m.meanJustificationScore.scoredAttempts).toBe(1);
    expect(m.meanJustificationScore.value).toBeCloseTo(0.5, 10);
    expect(m.verification.value).toBe(0);
  });

  it("ignores attempts whose case is outside the set (defensive)", () => {
    const cases: MetricCase[] = [{ caseId: "c1", errorType: "NONE" }];
    const attempts: MetricAttempt[] = [
      {
        attemptId: "a1",
        studentId: "s1",
        caseId: "c-other", // not in the set
        decision: "accept",
        decisionCorrect: 1,
        verifiedBeforeDecision: true,
        justificationScore: 1,
      },
    ];
    const m = computeCaseSetMetrics(attempts, cases);
    // `submitted` still includes the attempt (it is a submitted attempt),
    // but it should not contribute to any per-case tally because the case
    // is outside the scope. The function silently drops it.
    expect(m.overReliance.denominator).toBe(0);
    expect(m.overRejection.denominator).toBe(0);
    for (const row of m.detectionByErrorType) expect(row.attempts).toBe(0);
  });
});

describe("prePostDelta", () => {
  it("post minus pre across the four rates", () => {
    const { attempts: pre, cases: preCases } = seedClass({
      scoreFor: () => 0.5,
    });
    const { attempts: post, cases: postCases } = seedClass({
      scoreFor: () => 0.9,
    });
    const delta = prePostDelta(
      computeCaseSetMetrics(pre, preCases),
      computeCaseSetMetrics(post, postCases),
    );
    // Over-reliance / over-rejection / verification are identical across
    // the two synthetic seeds — the only real delta is the score.
    expect(delta.overReliance).toBeCloseTo(0, 10);
    expect(delta.overRejection).toBeCloseTo(0, 10);
    expect(delta.verification).toBeCloseTo(0, 10);
    expect(delta.meanJustificationScore).toBeCloseTo(0.4, 10);
  });

  it("returns null if either side is null", () => {
    const empty = computeCaseSetMetrics([], []);
    const something = computeCaseSetMetrics(
      [
        {
          attemptId: "a1",
          studentId: "s1",
          caseId: "c1",
          decision: "accept",
          decisionCorrect: 1,
          verifiedBeforeDecision: true,
          justificationScore: 0.7,
        },
      ],
      [{ caseId: "c1", errorType: "NONE" }],
    );
    const delta = prePostDelta(empty, something);
    expect(delta.overReliance).toBeNull();
    expect(delta.overRejection).toBeNull();
    expect(delta.verification).toBeNull();
    expect(delta.meanJustificationScore).toBeNull();
  });
});
