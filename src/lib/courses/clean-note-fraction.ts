/**
 * Clean-note fraction rule for Scribe Check case sets.
 *
 * Scribe Check cases have a `clean_note` boolean — true means no planted
 * errors. The product target is ~20% clean-note cases per set so students
 * practice "don't over-flag a good draft" (AC2). This helper produces a
 * non-blocking warning when a set drifts far from that target, mirroring the
 * NONE-fraction warning pattern for AI Second Opinion sets.
 */
import { SCRIBE_CLEAN_NOTE_TARGET_RATIO } from "@config/scribe";

export type CleanNoteFractionStatus = "empty" | "low" | "high" | "ok";

export type CleanNoteFractionSummary = {
  total: number;
  clean: number;
  fractionBp: number;
  status: CleanNoteFractionStatus;
  warning: string | null;
};

// Tolerance around the target ratio before warning: ±10 percentage points.
// A 5-case set at 0% or 40% warns; 20% (1/5) is dead center; 10% and 30% pass.
const CLEAN_NOTE_TOLERANCE_BP = 1000;

const TARGET_BP = Math.round(SCRIBE_CLEAN_NOTE_TARGET_RATIO * 10000);

export function computeCleanNoteFraction(
  cleanNoteFlags: ReadonlyArray<boolean>,
): CleanNoteFractionSummary {
  const total = cleanNoteFlags.length;
  const clean = cleanNoteFlags.filter(Boolean).length;
  if (total === 0) {
    return {
      total: 0,
      clean: 0,
      fractionBp: 0,
      status: "empty",
      warning: "Add at least one case.",
    };
  }
  const fractionBp = Math.round((clean / total) * 10000);
  const minBp = Math.max(0, TARGET_BP - CLEAN_NOTE_TOLERANCE_BP);
  const maxBp = Math.min(10000, TARGET_BP + CLEAN_NOTE_TOLERANCE_BP);
  if (fractionBp < minBp) {
    return {
      total,
      clean,
      fractionBp,
      status: "low",
      warning: `Only ${formatPercent(fractionBp)} of this set is clean-note cases. Aim for ~${formatPercent(TARGET_BP)}.`,
    };
  }
  if (fractionBp > maxBp) {
    return {
      total,
      clean,
      fractionBp,
      status: "high",
      warning: `${formatPercent(fractionBp)} of this set is clean-note cases. Aim for ~${formatPercent(TARGET_BP)}.`,
    };
  }
  return { total, clean, fractionBp, status: "ok", warning: null };
}

export function formatPercent(fractionBp: number): string {
  return `${(fractionBp / 100).toFixed(1)}%`;
}
