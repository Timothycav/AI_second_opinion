/**
 * Single source of truth for the Claude model used across the app.
 *
 * Rule: no other file in the codebase may hard-code a model name. Import
 * CLAUDE_MODEL from here. If you need a different model for a specific call
 * site (e.g. opus for a nuanced grading pass), add a named export below and
 * justify it in docs/stack-decision.md.
 */
export const CLAUDE_MODEL = "claude-sonnet-5-6";

/**
 * Max tokens returned by Claude in a single response. Tunable per call site
 * via the SDK options, but this is the default cap.
 */
export const CLAUDE_MAX_TOKENS = 1024;
