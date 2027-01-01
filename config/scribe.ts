/**
 * Scribe Check tunables. Keep these in one file so grading/matching thresholds
 * can change without touching scoring/judge code.
 */

/**
 * Minimum fraction of character overlap between a student flag span and a
 * planted-error span to count the error as "caught". 0.5 means the student
 * highlight must cover ≥ 50% of the planted span (or vice versa — see
 * scoring.ts for exact semantics).
 */
export const SCRIBE_OVERLAP_THRESHOLD = 0.5;

/**
 * For omission errors (planted `MISS` entries), the scope the student's
 * insertion marker must fall within to count as a catch. `"sentence"` means
 * the marker must anchor within the same sentence as the expected insertion;
 * `"line"` means within the same draft line (stricter).
 */
export const SCRIBE_OMISSION_SCOPE: "sentence" | "line" = "sentence";

/**
 * Target fraction of "clean notes" (no planted errors) inside any Scribe
 * case_set. Used to surface a non-blocking publish warning when a faculty
 * set drifts far from this ratio. Default 0.2 (20%).
 */
export const SCRIBE_CLEAN_NOTE_TARGET_RATIO = 0.2;

/**
 * Feature flag for the faculty-only "Suggest errors" LLM helper on the
 * case-authoring form. Off by default — ships in MVP but hidden until
 * content-author validation passes.
 */
export const FEATURE_SCRIBE_SUGGEST_ERRORS = false;
