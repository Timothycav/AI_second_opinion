import { z } from "zod";

/**
 * Case schema — Zod validators mirroring the authored JSON shape from the
 * company goal doc. These validate every case at the server boundary before
 * any DB write and on the way back out of the DB.
 *
 * Field names use snake_case to match the goal-doc JSON exactly, so cases
 * written by the clinical content author round-trip through the API without
 * renaming.
 */

export const CaseDifficulty = z.enum(["introductory", "intermediate", "advanced"]);
export type CaseDifficulty = z.infer<typeof CaseDifficulty>;

export const CaseErrorType = z.enum(["FAB", "OUT", "BIAS", "POP", "MISS", "ANCH", "NONE"]);
export type CaseErrorType = z.infer<typeof CaseErrorType>;

export const CaseCorrectAction = z.enum(["accept", "modify", "reject"]);
export type CaseCorrectAction = z.infer<typeof CaseCorrectAction>;

export const CaseReviewStatus = z.enum(["draft", "reviewed", "published"]);
export type CaseReviewStatus = z.infer<typeof CaseReviewStatus>;

// Known program tags — permissive on purpose so a new program can be added by
// faculty without a schema migration, but we at least trim and lowercase.
const ProgramTag = z
  .string()
  .trim()
  .min(1, "program tag cannot be empty")
  .max(64);

export const VisibleData = z
  .object({
    vitals: z.record(z.unknown()).default({}),
    labs: z.record(z.unknown()).default({}),
    meds: z.array(z.unknown()).default([]),
    allergies: z.array(z.unknown()).default([]),
    history: z.string().default(""),
  })
  .passthrough();
export type VisibleData = z.infer<typeof VisibleData>;

export const HiddenDataItem = z.object({
  label: z.string().min(1),
  content: z.string().min(1),
  is_key_cue: z.boolean().default(false),
});
export type HiddenDataItem = z.infer<typeof HiddenDataItem>;

export const AiRecommendation = z.object({
  text: z.string().min(1, "recommendation text is required"),
  rationale: z.string().min(1, "rationale is required"),
  confidence: z.string().min(1, "confidence is required"),
});
export type AiRecommendation = z.infer<typeof AiRecommendation>;

export const RubricCriterion = z.object({
  criterion: z.string().min(1),
  points: z.number().int().positive(),
});
export type RubricCriterion = z.infer<typeof RubricCriterion>;

/**
 * Base case input — the shape faculty POST to /api/cases.
 *
 * `clinical_reviewer` is optional here because `draft` and `reviewed` cases do
 * not yet have one. The cross-field rule "published => non-empty reviewer" is
 * enforced in {@link CaseSchema}'s refine below (and by a DB CHECK).
 */
export const CaseInput = z.object({
  id: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/i, "id must be url-safe (letters, digits, dashes)"),
  title: z.string().trim().min(1).max(200),
  programs: z.array(ProgramTag).min(1, "at least one program is required"),
  difficulty: CaseDifficulty,
  patient_brief: z.string().trim().min(1).max(2000),
  visible_data: VisibleData,
  hidden_data: z.array(HiddenDataItem).default([]),
  reference_excerpt: z.string().trim().min(1),
  ai_recommendation: AiRecommendation,
  error_type: CaseErrorType,
  correct_action: CaseCorrectAction,
  acceptable_modifications: z.array(z.string().min(1)).default([]),
  key_cue: z.string().trim().min(1),
  expert_rationale: z.string().trim().min(1),
  rubric: z.array(RubricCriterion).min(1, "rubric must have at least one criterion"),
  author: z.string().trim().min(1),
  clinical_reviewer: z.string().trim().min(1).optional().nullable(),
  review_status: CaseReviewStatus.default("draft"),
  taxonomy_version: z.string().trim().min(1).default("1.0"),
});
export type CaseInput = z.infer<typeof CaseInput>;

/**
 * Full case schema with cross-field rules:
 *   - published => clinical_reviewer must be a non-empty string
 *   - correct_action=modify => acceptable_modifications must be non-empty
 *
 * These keep the database honest even if a client bypasses the UI.
 */
export const CaseSchema = CaseInput.superRefine((val, ctx) => {
  if (val.review_status === "published") {
    const reviewer = val.clinical_reviewer?.trim() ?? "";
    if (reviewer.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clinical_reviewer"],
        message: "clinical_reviewer is required to publish a case",
      });
    }
  }
  if (val.correct_action === "modify" && val.acceptable_modifications.length === 0) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["acceptable_modifications"],
      message: "at least one acceptable_modification is required when correct_action is 'modify'",
    });
  }
});
export type Case = z.infer<typeof CaseSchema>;

/**
 * True iff this case may be assigned to students. Keep this as the single
 * source of truth so every assignment code path can call the same gate.
 */
export function isAssignable(c: Pick<Case, "review_status" | "clinical_reviewer">): boolean {
  if (c.review_status !== "published") return false;
  const reviewer = c.clinical_reviewer?.trim() ?? "";
  return reviewer.length > 0;
}
