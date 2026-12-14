import { z } from "zod";

/**
 * Attempt API validators. Mirror the DB constraints so bad input is rejected
 * before it touches the database.
 */

export const AttemptDecision = z.enum(["accept", "modify", "reject"]);
export type AttemptDecision = z.infer<typeof AttemptDecision>;

/**
 * Known event kinds. New kinds can be logged without a code change because the
 * column is text — this list is the set the client UI emits today.
 */
export const KNOWN_EVENT_KINDS = [
  "view_brief",
  "view_recommendation",
  "reveal_hidden",
  "open_reference",
  "chat_sent",
  "chat_received",
  "decision_submitted",
] as const;
export type KnownEventKind = (typeof KNOWN_EVENT_KINDS)[number];

export const AttemptEventInput = z.object({
  kind: z.string().trim().min(1).max(64),
  payload: z.record(z.unknown()).default({}),
});
export type AttemptEventInput = z.infer<typeof AttemptEventInput>;

export const JUSTIFICATION_MIN_WORDS = 50;
export const JUSTIFICATION_MAX_WORDS = 250;

/**
 * Word count used by both the client meter and the server-side validator.
 * Collapses runs of whitespace and ignores leading/trailing space so the two
 * sides agree on what "a word" is.
 */
export function wordCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

const JustificationString = z
  .string()
  .trim()
  .refine((s) => wordCount(s) >= JUSTIFICATION_MIN_WORDS, {
    message: `justification must be at least ${JUSTIFICATION_MIN_WORDS} words`,
  })
  .refine((s) => wordCount(s) <= JUSTIFICATION_MAX_WORDS, {
    message: `justification must be at most ${JUSTIFICATION_MAX_WORDS} words`,
  });

export const AttemptDecisionInput = z
  .object({
    decision: AttemptDecision,
    modification_text: z.string().trim().min(1).max(2000).optional(),
    justification: JustificationString,
  })
  .superRefine((val, ctx) => {
    if (val.decision === "modify") {
      const mod = val.modification_text?.trim() ?? "";
      if (mod.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["modification_text"],
          message: "modification_text is required when decision is 'modify'",
        });
      }
    }
  });
export type AttemptDecisionInput = z.infer<typeof AttemptDecisionInput>;
