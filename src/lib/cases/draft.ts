/**
 * Pure helpers for converting between the authored Case JSON and the draft
 * shape the editor UI mutates. Lives in `lib/cases` (not the client bundle)
 * so Vitest can import without pulling React/Next.
 *
 * The editor imports these via the client component and re-exports its own
 * wrappers to keep the import surface tight.
 */

import type {
  Case,
  CaseCorrectAction,
  CaseDifficulty,
  CaseErrorType,
  CaseReviewStatus,
  HiddenDataItem,
  RubricCriterion,
} from "./schema";

export type KeyValueRow = { key: string; value: string };

export type VisibleDataDraft = {
  vitals: KeyValueRow[];
  labs: KeyValueRow[];
  meds: string[];
  allergies: string[];
  history: string;
};

export type CaseDraft = {
  id: string;
  title: string;
  programs: string[];
  difficulty: CaseDifficulty;
  patient_brief: string;
  visible_data: VisibleDataDraft;
  hidden_data: HiddenDataItem[];
  reference_excerpt: string;
  ai_recommendation: {
    text: string;
    rationale: string;
    confidence: string;
  };
  error_type: CaseErrorType;
  correct_action: CaseCorrectAction;
  acceptable_modifications: string[];
  key_cue: string;
  expert_rationale: string;
  rubric: RubricCriterion[];
  author: string;
  clinical_reviewer: string;
  review_status: CaseReviewStatus;
  taxonomy_version: string;
};

function recordToRows(record: Record<string, unknown>): KeyValueRow[] {
  return Object.entries(record).map(([key, value]) => ({
    key,
    value: typeof value === "string" ? value : JSON.stringify(value),
  }));
}

function rowsToRecord(rows: KeyValueRow[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const row of rows) {
    const key = row.key.trim();
    if (!key) continue;
    result[key] = row.value;
  }
  return result;
}

export function makeEmptyDraft(): CaseDraft {
  return {
    id: "",
    title: "",
    programs: [""],
    difficulty: "intermediate",
    patient_brief: "",
    visible_data: {
      vitals: [{ key: "", value: "" }],
      labs: [{ key: "", value: "" }],
      meds: [""],
      allergies: [""],
      history: "",
    },
    hidden_data: [{ label: "", content: "", is_key_cue: false }],
    reference_excerpt: "",
    ai_recommendation: { text: "", rationale: "", confidence: "" },
    error_type: "NONE",
    correct_action: "accept",
    acceptable_modifications: [],
    key_cue: "",
    expert_rationale: "",
    rubric: [{ criterion: "", points: 1 }],
    author: "",
    clinical_reviewer: "",
    review_status: "draft",
    taxonomy_version: "1.0",
  };
}

export function caseToDraft(existing: Case): CaseDraft {
  return {
    id: existing.id,
    title: existing.title,
    programs: existing.programs.length > 0 ? existing.programs : [""],
    difficulty: existing.difficulty,
    patient_brief: existing.patient_brief,
    visible_data: {
      vitals: recordToRows(existing.visible_data.vitals),
      labs: recordToRows(existing.visible_data.labs),
      meds: existing.visible_data.meds.map((m) =>
        typeof m === "string" ? m : JSON.stringify(m),
      ),
      allergies: existing.visible_data.allergies.map((a) =>
        typeof a === "string" ? a : JSON.stringify(a),
      ),
      history: existing.visible_data.history,
    },
    hidden_data:
      existing.hidden_data.length > 0
        ? existing.hidden_data
        : [{ label: "", content: "", is_key_cue: false }],
    reference_excerpt: existing.reference_excerpt,
    ai_recommendation: { ...existing.ai_recommendation },
    error_type: existing.error_type,
    correct_action: existing.correct_action,
    acceptable_modifications: existing.acceptable_modifications,
    key_cue: existing.key_cue,
    expert_rationale: existing.expert_rationale,
    rubric: existing.rubric.length > 0 ? existing.rubric : [{ criterion: "", points: 1 }],
    author: existing.author,
    clinical_reviewer: existing.clinical_reviewer ?? "",
    review_status: existing.review_status,
    taxonomy_version: existing.taxonomy_version || "1.0",
  };
}

/**
 * Collapses a draft into the authored JSON shape that CaseSchema expects. Blank
 * rows in record-like and list-like inputs are dropped silently — they are UX
 * scaffolding, not intent.
 */
export function draftToCaseInput(
  draft: CaseDraft,
  overrideStatus?: CaseReviewStatus,
): unknown {
  return {
    id: draft.id.trim(),
    title: draft.title.trim(),
    programs: draft.programs.map((p) => p.trim()).filter(Boolean),
    difficulty: draft.difficulty,
    patient_brief: draft.patient_brief.trim(),
    visible_data: {
      vitals: rowsToRecord(draft.visible_data.vitals),
      labs: rowsToRecord(draft.visible_data.labs),
      meds: draft.visible_data.meds.map((m) => m.trim()).filter(Boolean),
      allergies: draft.visible_data.allergies.map((a) => a.trim()).filter(Boolean),
      history: draft.visible_data.history,
    },
    hidden_data: draft.hidden_data
      .map((item) => ({
        label: item.label.trim(),
        content: item.content.trim(),
        is_key_cue: item.is_key_cue,
      }))
      .filter((item) => item.label.length > 0 || item.content.length > 0),
    reference_excerpt: draft.reference_excerpt.trim(),
    ai_recommendation: {
      text: draft.ai_recommendation.text.trim(),
      rationale: draft.ai_recommendation.rationale.trim(),
      confidence: draft.ai_recommendation.confidence.trim(),
    },
    error_type: draft.error_type,
    correct_action: draft.correct_action,
    acceptable_modifications: draft.acceptable_modifications
      .map((m) => m.trim())
      .filter(Boolean),
    key_cue: draft.key_cue.trim(),
    expert_rationale: draft.expert_rationale.trim(),
    rubric: draft.rubric
      .map((r) => ({
        criterion: r.criterion.trim(),
        points: Math.max(1, Math.floor(r.points)),
      }))
      .filter((r) => r.criterion.length > 0),
    author: draft.author.trim(),
    clinical_reviewer:
      draft.clinical_reviewer.trim().length > 0 ? draft.clinical_reviewer.trim() : null,
    review_status: overrideStatus ?? draft.review_status,
    taxonomy_version: draft.taxonomy_version?.trim() || "1.0",
  };
}
