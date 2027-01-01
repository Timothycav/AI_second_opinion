import { z } from "zod";

/**
 * Authored Scribe Check case — matches the JSON shape in AIS-90 plan §4.
 * Used by:
 *   - scripts/seed-scribe-cases.mjs (validates every seed on load)
 *   - /api/scribe/cases (faculty authoring — validates POST / PATCH bodies)
 *   - src/lib/scribe/draft.ts (input type for assembleDraft)
 */

export const SCRIBE_TAXONOMY_CODES = [
  "FAB",
  "OUT",
  "BIAS",
  "POP",
  "MISS",
  "ANCH",
] as const;

export const SCRIBE_SEVERITIES = ["minor", "moderate", "critical"] as const;

export const SCRIBE_NOTE_TYPES = [
  "soap",
  "nursing_shift",
  "sbar",
  "discharge_summary",
  "progress_note",
  "handoff",
  "other",
] as const;

export const SCRIBE_REVIEW_STATUSES = ["draft", "reviewed", "published"] as const;

export const ScribeTranscriptTurn = z.object({
  line: z.number().int().positive(),
  speaker: z.string().min(1).max(40),
  text: z.string().min(1),
});
export type ScribeTranscriptTurn = z.infer<typeof ScribeTranscriptTurn>;

export const ScribePlantedError = z.object({
  id: z.string().min(1).max(40),
  gold_text: z.string(),
  error_text: z.string(),
  code: z.enum(SCRIBE_TAXONOMY_CODES),
  subtype: z.string().min(1).max(120),
  severity: z.enum(SCRIBE_SEVERITIES),
  transcript_lines: z.array(z.number().int().positive()).min(1),
  teaching_point: z.string().min(1),
});
export type ScribePlantedError = z.infer<typeof ScribePlantedError>;

export const ScribeCaseAuthored = z
  .object({
    case_type: z.literal("scribe_check"),
    id: z.string().min(1).max(60),
    slug: z.string().min(1).max(120),
    title: z.string().min(1).max(240),
    programs: z.array(z.string().min(1)).min(1),
    note_type: z.enum(SCRIBE_NOTE_TYPES),
    student_role: z.string().min(1),
    setting: z.string().min(1),
    patient_brief: z.string().min(1),
    transcript: z.array(ScribeTranscriptTurn).min(1),
    gold_note: z.string().min(1),
    planted_errors: z.array(ScribePlantedError),
    clean_note: z.boolean(),
    taxonomy_version: z.string().min(1),
    author: z.string().min(1),
    clinical_reviewer: z.string().nullable(),
    review_status: z.enum(SCRIBE_REVIEW_STATUSES),
  })
  .superRefine((v, ctx) => {
    if (v.clean_note && v.planted_errors.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "clean_note=true requires planted_errors=[]",
        path: ["planted_errors"],
      });
    }
    if (!v.clean_note && v.planted_errors.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "clean_note=false requires at least one planted error",
        path: ["planted_errors"],
      });
    }
    if (v.review_status === "published" && !v.clinical_reviewer) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "published cases require clinical_reviewer",
        path: ["clinical_reviewer"],
      });
    }
    // Planted error ids must be unique per case (scoring keys on them).
    const seen = new Set<string>();
    for (const e of v.planted_errors) {
      if (seen.has(e.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `duplicate planted error id: ${e.id}`,
          path: ["planted_errors"],
        });
      }
      seen.add(e.id);
    }
    // Transcript line numbers must be monotonic + unique (evidence_line relies on it).
    let prev = 0;
    for (const t of v.transcript) {
      if (t.line <= prev) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `transcript lines must be strictly increasing (got ${t.line} after ${prev})`,
          path: ["transcript"],
        });
      }
      prev = t.line;
    }
    // Every planted-error transcript_line must exist.
    const transcriptLineSet = new Set(v.transcript.map((t) => t.line));
    for (const e of v.planted_errors) {
      for (const line of e.transcript_lines) {
        if (!transcriptLineSet.has(line)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `planted error ${e.id} references missing transcript line ${line}`,
            path: ["planted_errors"],
          });
        }
      }
    }
    // For non-MISS errors, error_text must appear in gold_note exactly zero times
    // and the AI draft will be built by substituting gold_text → error_text.
    // The draft assembler (draft.ts) enforces the MISS/non-MISS contract
    // structurally, so we only validate the easy shape here.
    for (const e of v.planted_errors) {
      if (e.code === "MISS") {
        if (e.gold_text.trim().length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `MISS error ${e.id} must have non-empty gold_text (the omitted content)`,
            path: ["planted_errors"],
          });
        }
      } else {
        if (e.gold_text.trim().length === 0) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${e.code} error ${e.id} needs gold_text (the correct span)`,
            path: ["planted_errors"],
          });
        }
      }
    }
  });
export type ScribeCaseAuthored = z.infer<typeof ScribeCaseAuthored>;

/**
 * Student-facing projection. Strips every field the student must not see:
 * planted_errors, gold_note, and any teaching_point. Transcript + patient brief
 * + setting + note type + role + title stay visible.
 */
export function toStudentView(c: ScribeCaseAuthored) {
  const { planted_errors: _pe, gold_note: _gn, clinical_reviewer: _cr, ...safe } = c;
  return safe;
}
export type ScribeCaseStudentView = ReturnType<typeof toStudentView>;
