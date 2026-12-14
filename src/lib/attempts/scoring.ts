/**
 * Decision scoring — pure, deterministic comparison of a student's submitted
 * decision against the authored `correct_action` + `acceptable_modifications`.
 *
 * Kept free of `server-only` so it can be unit-tested and reused anywhere.
 * Ships with a ≥20-fixture test suite (scoring.test.ts) that must stay at
 * 100% match — the correctness guarantee for the debrief screen.
 */

export type DecisionScoreInput = {
  decision: "accept" | "modify" | "reject";
  modification_text?: string | null;
  correct_action: "accept" | "modify" | "reject";
  acceptable_modifications: string[];
};

export type DecisionScoreResult = {
  correct: boolean;
  /** Short, student-readable reason. Safe to render on the debrief. */
  reason:
    | "matches_correct_action"
    | "matches_correct_action_and_modification"
    | "wrong_action"
    | "modification_does_not_match"
    | "modification_text_missing";
};

/**
 * Normalize a phrase for substring comparison: lowercase, collapse whitespace.
 * Punctuation is left in place — authors picked specific wording for a reason
 * and we only want to tolerate case/whitespace drift.
 */
function normalize(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * True iff `modificationText` contains at least one of the `acceptable`
 * phrases, after normalizing both sides. Empty list of acceptable phrases
 * means no match is possible (this should never happen for a well-formed
 * case because CaseSchema blocks it, but we fail closed rather than open).
 */
function modificationMatches(
  modificationText: string,
  acceptable: string[],
): boolean {
  if (acceptable.length === 0) return false;
  const haystack = normalize(modificationText);
  if (haystack.length === 0) return false;
  for (const phrase of acceptable) {
    const needle = normalize(phrase);
    if (needle.length === 0) continue;
    if (haystack.includes(needle)) return true;
  }
  return false;
}

/**
 * Score a submitted decision. Pure function — same input always gives the
 * same output.
 *
 * Rules:
 *   - If decision ≠ correct_action: `correct=false`, reason=`wrong_action`.
 *   - If decision = correct_action and correct_action ≠ modify:
 *     `correct=true`, reason=`matches_correct_action`.
 *   - If decision = correct_action = modify:
 *     requires modification_text to contain at least one acceptable_modifications
 *     phrase (case/whitespace insensitive). If text missing, reason is
 *     `modification_text_missing`; if present but no match,
 *     `modification_does_not_match`.
 */
export function scoreDecision(input: DecisionScoreInput): DecisionScoreResult {
  if (input.decision !== input.correct_action) {
    return { correct: false, reason: "wrong_action" };
  }
  if (input.correct_action !== "modify") {
    return { correct: true, reason: "matches_correct_action" };
  }
  const text = input.modification_text?.trim() ?? "";
  if (text.length === 0) {
    return { correct: false, reason: "modification_text_missing" };
  }
  if (!modificationMatches(text, input.acceptable_modifications)) {
    return { correct: false, reason: "modification_does_not_match" };
  }
  return { correct: true, reason: "matches_correct_action_and_modification" };
}
