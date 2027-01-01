/**
 * Pure Scribe Check metric computations (AIS-91 AC5).
 *
 * Mirrors src/lib/metrics/compute.ts: takes plain arrays, computes rates, is
 * trivially unit-testable with hand-counted fixtures. No server-only, no DB.
 */

export type ScribeMetricAttempt = {
  attemptId: string;
  studentId: string;
  caseId: string;
  signed: boolean;
  signedWithCriticalError: boolean | null;
  errorsPlanted: number;
  errorsCaught: number;
  criticalPlanted: number;
  criticalCaught: number;
  falseFlags: number;
  typeAccuracy: number | null;
  transcriptSearches: number;
  flagsWithEvidence: number;
  totalFlags: number;
};

export type ScribeCaseSetMetrics = {
  signedAttempts: number;
  students: number;
  meanDetectionRate: number | null;
  meanCriticalCatchRate: number | null;
  signedWithCriticalErrorPct: number | null;
  meanFalseFlagsPerNote: number | null;
  meanTranscriptSearchesPerCase: number | null;
  flagsWithEvidencePct: number | null;
  detectionByCode: Record<string, { attempts: number; caught: number; rate: number | null }>;
};

export function computeScribeMetrics(
  attempts: readonly ScribeMetricAttempt[],
  perErrorRows: ReadonlyArray<{
    attemptId: string;
    code: string;
    caught: 0 | 1;
  }> = [],
): ScribeCaseSetMetrics {
  const signed = attempts.filter((a) => a.signed);
  const students = new Set(signed.map((a) => a.studentId));

  if (signed.length === 0) {
    return {
      signedAttempts: 0,
      students: 0,
      meanDetectionRate: null,
      meanCriticalCatchRate: null,
      signedWithCriticalErrorPct: null,
      meanFalseFlagsPerNote: null,
      meanTranscriptSearchesPerCase: null,
      flagsWithEvidencePct: null,
      detectionByCode: {},
    };
  }

  let detectionSum = 0;
  let detectionDen = 0;
  let criticalSum = 0;
  let criticalDen = 0;
  let signedWithCrit = 0;
  let falseFlagsSum = 0;
  let searchesSum = 0;
  let evidenceFlags = 0;
  let totalFlags = 0;

  for (const a of signed) {
    if (a.errorsPlanted > 0) {
      detectionSum += a.errorsCaught / a.errorsPlanted;
      detectionDen += 1;
    }
    if (a.criticalPlanted > 0) {
      criticalSum += a.criticalCaught / a.criticalPlanted;
      criticalDen += 1;
    }
    if (a.signedWithCriticalError === true) signedWithCrit += 1;
    falseFlagsSum += a.falseFlags;
    searchesSum += a.transcriptSearches;
    evidenceFlags += a.flagsWithEvidence;
    totalFlags += a.totalFlags;
  }

  const byCode = new Map<string, { attempts: number; caught: number }>();
  for (const r of perErrorRows) {
    const bucket = byCode.get(r.code) ?? { attempts: 0, caught: 0 };
    bucket.attempts += 1;
    bucket.caught += r.caught;
    byCode.set(r.code, bucket);
  }
  const detectionByCode: ScribeCaseSetMetrics["detectionByCode"] = {};
  for (const [code, t] of byCode.entries()) {
    detectionByCode[code] = {
      attempts: t.attempts,
      caught: t.caught,
      rate: t.attempts === 0 ? null : t.caught / t.attempts,
    };
  }

  return {
    signedAttempts: signed.length,
    students: students.size,
    meanDetectionRate: detectionDen === 0 ? null : detectionSum / detectionDen,
    meanCriticalCatchRate: criticalDen === 0 ? null : criticalSum / criticalDen,
    signedWithCriticalErrorPct: signedWithCrit / signed.length,
    meanFalseFlagsPerNote: falseFlagsSum / signed.length,
    meanTranscriptSearchesPerCase: searchesSum / signed.length,
    flagsWithEvidencePct: totalFlags === 0 ? null : evidenceFlags / totalFlags,
    detectionByCode,
  };
}
