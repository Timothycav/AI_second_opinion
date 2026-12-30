import "server-only";

import type { CaseInsert, CaseRow } from "@/db/schema/cases";

import {
  AiRecommendation,
  type Case,
  CaseSchema,
  HiddenDataItem,
  RubricCriterion,
  VisibleData,
} from "./schema";

/**
 * DB row (camelCase) → authored case JSON (snake_case). JSONB columns come
 * back as `unknown` from Drizzle; we re-validate with the field schemas so a
 * manually-edited row still produces a trustworthy object.
 */
export function rowToCase(row: CaseRow): Case {
  const parsed = CaseSchema.parse({
    id: row.slug,
    title: row.title,
    programs: row.programs,
    difficulty: row.difficulty,
    patient_brief: row.patientBrief,
    visible_data: VisibleData.parse(row.visibleData),
    hidden_data: HiddenDataItem.array().parse(row.hiddenData),
    reference_excerpt: row.referenceExcerpt,
    ai_recommendation: AiRecommendation.parse(row.aiRecommendation),
    error_type: row.errorType,
    correct_action: row.correctAction,
    acceptable_modifications: row.acceptableModifications,
    key_cue: row.keyCue,
    expert_rationale: row.expertRationale,
    rubric: RubricCriterion.array().parse(row.rubric),
    author: row.author,
    clinical_reviewer: row.clinicalReviewer,
    review_status: row.reviewStatus,
    taxonomy_version: row.taxonomyVersion,
  });
  return parsed;
}

/**
 * Validated case → DB insert payload. Keeps slug/id mapping in one place.
 */
export function caseToInsert(c: Case): CaseInsert {
  return {
    slug: c.id,
    title: c.title,
    programs: c.programs,
    difficulty: c.difficulty,
    patientBrief: c.patient_brief,
    visibleData: c.visible_data,
    hiddenData: c.hidden_data,
    referenceExcerpt: c.reference_excerpt,
    aiRecommendation: c.ai_recommendation,
    errorType: c.error_type,
    correctAction: c.correct_action,
    acceptableModifications: c.acceptable_modifications,
    keyCue: c.key_cue,
    expertRationale: c.expert_rationale,
    rubric: c.rubric,
    author: c.author,
    clinicalReviewer: c.clinical_reviewer ?? null,
    reviewStatus: c.review_status,
    taxonomyVersion: c.taxonomy_version,
  };
}
