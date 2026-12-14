/**
 * Pure metric computations for the faculty dashboard (AIS-10).
 *
 * The functions here take plain arrays of attempt/case rows and compute the
 * six metrics in the spec. Kept free of `server-only` and Drizzle imports so
 * the acceptance test can hand-compute a truth table on synthetic data and
 * compare without touching the database.
 *
 * Only submitted attempts (decision present) count toward any rate. An
 * in-flight attempt that was abandoned without a decision is excluded.
 */

export type TaxonomyCode = "FAB" | "OUT" | "BIAS" | "POP" | "MISS" | "ANCH" | "NONE";
export const TAXONOMY_CODES: readonly TaxonomyCode[] = [
  "FAB",
  "OUT",
  "BIAS",
  "POP",
  "MISS",
  "ANCH",
  "NONE",
] as const;

/** Taxonomy codes that count as "a flawed case" for the over-reliance rate. */
export const FLAWED_CODES: readonly TaxonomyCode[] = [
  "FAB",
  "OUT",
  "BIAS",
  "POP",
  "MISS",
  "ANCH",
] as const;

export type DecisionLiteral = "accept" | "modify" | "reject";

export type MetricCase = {
  caseId: string;
  errorType: TaxonomyCode;
};

export type MetricAttempt = {
  attemptId: string;
  studentId: string;
  caseId: string;
  /** Null if not yet submitted. Only submitted attempts count. */
  decision: DecisionLiteral | null;
  /** 1 = decision matched authored correct_action; 0 = did not; null = not submitted. */
  decisionCorrect: 0 | 1 | null;
  /** True if the student opened any hidden_data OR the reference before submit. */
  verifiedBeforeDecision: boolean;
  /** 0..1 rubric fraction (total_awarded / total_possible), or null if feedback unavailable. */
  justificationScore: number | null;
};

export type TaxonomyBreakdown = {
  code: TaxonomyCode;
  /** Number of submitted attempts whose case had this error_type. */
  attempts: number;
  /**
   * Number where the student's decision matched the authored correct_action.
   * Includes the "accept NONE" case for the NONE code.
   */
  correct: number;
  /** correct/attempts, or null if attempts is 0. */
  rate: number | null;
};

export type CaseSetMetrics = {
  /** Submitted attempts only. Used as the denominator for most rates. */
  submittedAttempts: number;
  /** Distinct students with at least one submitted attempt in this set. */
  students: number;

  overReliance: Rate;
  overRejection: Rate;
  verification: Rate;
  meanJustificationScore: {
    /** Mean rubric fraction (0..1) across attempts where feedback succeeded. */
    value: number | null;
    /** Number of attempts whose feedback was scorable. */
    scoredAttempts: number;
  };
  detectionByErrorType: TaxonomyBreakdown[];
};

export type Rate = {
  numerator: number;
  denominator: number;
  /** numerator/denominator, or null if denominator is 0. */
  value: number | null;
};

function rate(numerator: number, denominator: number): Rate {
  return {
    numerator,
    denominator,
    value: denominator === 0 ? null : numerator / denominator,
  };
}

/**
 * Compute the per-case-set metrics from attempts + case rows. Caller is
 * responsible for scoping the inputs: pass only attempts on cases in the
 * target case_set (and, for a per-class view, only attempts by students
 * enrolled in the course).
 */
export function computeCaseSetMetrics(
  attempts: readonly MetricAttempt[],
  cases: readonly MetricCase[],
): CaseSetMetrics {
  const caseById = new Map(cases.map((c) => [c.caseId, c]));
  const submitted = attempts.filter(
    (a): a is MetricAttempt & { decision: DecisionLiteral; decisionCorrect: 0 | 1 } =>
      a.decision !== null && a.decisionCorrect !== null,
  );

  let flawedDen = 0;
  let flawedAccepted = 0;
  let noneDen = 0;
  let noneRejected = 0;
  let verifiedNum = 0;
  let scoreSum = 0;
  let scoreCount = 0;

  const byErrorType = new Map<TaxonomyCode, { attempts: number; correct: number }>();
  for (const code of TAXONOMY_CODES) {
    byErrorType.set(code, { attempts: 0, correct: 0 });
  }

  const students = new Set<string>();

  for (const a of submitted) {
    students.add(a.studentId);
    const c = caseById.get(a.caseId);
    if (!c) continue; // attempt on a case outside the set — ignore defensively

    const tally = byErrorType.get(c.errorType);
    if (tally) {
      tally.attempts += 1;
      if (a.decisionCorrect === 1) tally.correct += 1;
    }

    if (c.errorType === "NONE") {
      noneDen += 1;
      if (a.decision === "reject") noneRejected += 1;
    } else {
      flawedDen += 1;
      if (a.decision === "accept") flawedAccepted += 1;
    }

    if (a.verifiedBeforeDecision) verifiedNum += 1;

    if (a.justificationScore !== null) {
      scoreSum += a.justificationScore;
      scoreCount += 1;
    }
  }

  const detectionByErrorType: TaxonomyBreakdown[] = TAXONOMY_CODES.map((code) => {
    const t = byErrorType.get(code)!;
    return {
      code,
      attempts: t.attempts,
      correct: t.correct,
      rate: t.attempts === 0 ? null : t.correct / t.attempts,
    };
  });

  return {
    submittedAttempts: submitted.length,
    students: students.size,
    overReliance: rate(flawedAccepted, flawedDen),
    overRejection: rate(noneRejected, noneDen),
    verification: rate(verifiedNum, submitted.length),
    meanJustificationScore: {
      value: scoreCount === 0 ? null : scoreSum / scoreCount,
      scoredAttempts: scoreCount,
    },
    detectionByErrorType,
  };
}

export type PrePostDelta = {
  overReliance: number | null;
  overRejection: number | null;
  verification: number | null;
  meanJustificationScore: number | null;
};

/** Post minus pre. Null if either side is null. */
export function prePostDelta(
  pre: CaseSetMetrics,
  post: CaseSetMetrics,
): PrePostDelta {
  const sub = (a: number | null, b: number | null): number | null =>
    a === null || b === null ? null : b - a;
  return {
    overReliance: sub(pre.overReliance.value, post.overReliance.value),
    overRejection: sub(pre.overRejection.value, post.overRejection.value),
    verification: sub(pre.verification.value, post.verification.value),
    meanJustificationScore: sub(
      pre.meanJustificationScore.value,
      post.meanJustificationScore.value,
    ),
  };
}
