/**
 * NONE-case rule for case sets.
 *
 * The product goal: assembling a set where ~25–30% of the cases carry the
 * NONE taxonomy tag. Enforced as a soft warning in the authoring UI — faculty
 * can still save an out-of-range set, but the warning stays visible.
 */

export const NONE_FRACTION_MIN_BP = 2500;
export const NONE_FRACTION_MAX_BP = 3000;

export type NoneFractionStatus = "empty" | "low" | "ok" | "high";

export type NoneFractionSummary = {
  total: number;
  none: number;
  fractionBp: number;
  status: NoneFractionStatus;
  warning: string | null;
};

export function computeNoneFraction(errorTypes: ReadonlyArray<string>): NoneFractionSummary {
  const total = errorTypes.length;
  const none = errorTypes.filter((t) => t === "NONE").length;
  if (total === 0) {
    return {
      total: 0,
      none: 0,
      fractionBp: 0,
      status: "empty",
      warning: "Add at least one case.",
    };
  }
  const fractionBp = Math.round((none / total) * 10000);
  if (fractionBp < NONE_FRACTION_MIN_BP) {
    return {
      total,
      none,
      fractionBp,
      status: "low",
      warning: `Only ${formatPercent(fractionBp)} of this set is NONE cases. Aim for 25–30%.`,
    };
  }
  if (fractionBp > NONE_FRACTION_MAX_BP) {
    return {
      total,
      none,
      fractionBp,
      status: "high",
      warning: `${formatPercent(fractionBp)} of this set is NONE cases. Aim for 25–30%.`,
    };
  }
  return { total, none, fractionBp, status: "ok", warning: null };
}

export function formatPercent(fractionBp: number): string {
  return `${(fractionBp / 100).toFixed(1)}%`;
}
