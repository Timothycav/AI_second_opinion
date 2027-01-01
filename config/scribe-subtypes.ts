/**
 * Per-code subtype allowlist for Scribe Check authoring.
 *
 * Board decision (AIS-92 / AIS-93): faculty pick a subtype from a short,
 * per-code typeahead. `"other (type your own)"` is always permitted so
 * unusual errors aren't blocked — but the committed value is still a single
 * string the student ultimately sees on the debrief. Students never see free
 * text _except_ the subtype the author chose.
 *
 * The set of subtypes here is seeded from the seed-scribe-cases.mjs canon
 * plus the obvious per-code misuses a faculty author might reach for. When
 * content authors hit the "other" path repeatedly for the same phrase, fold
 * it in here on the next pass instead of letting free text propagate.
 */

import { SCRIBE_TAXONOMY_CODES } from "@/lib/scribe/schema";

export const SCRIBE_SUBTYPE_OTHER = "other (type your own)" as const;

export const SCRIBE_SUBTYPES_BY_CODE = {
  FAB: [
    "wrong laterality",
    "wrong medication",
    "wrong dose unit",
    "wrong dose",
    "wrong speaker attribution",
    "invented vital sign",
    "invented history",
    "invented finding",
    "invented citation",
  ],
  OUT: [
    "outdated medication guidance",
    "outdated screening interval",
    "superseded guideline reference",
    "outdated dosing",
    "outdated vaccine schedule",
  ],
  BIAS: [
    "stigmatizing language",
    "demographic overgeneralization",
    "non-neutral framing",
    "blame language",
  ],
  POP: [
    "adult reference range on a child",
    "pediatric reference on an adult",
    "wrong population template",
    "wrong-setting template",
  ],
  MISS: [
    "symptom omitted",
    "pain report omitted",
    "follow-up omitted",
    "plan omitted",
    "vital sign omitted",
    "changed vital sign omitted",
    "medication omitted",
    "allergy omitted",
    "history omitted",
  ],
  ANCH: [
    "assessment ignores contradicting findings",
    "ignores new data",
    "single-diagnosis fixation",
  ],
} as const satisfies Record<(typeof SCRIBE_TAXONOMY_CODES)[number], readonly string[]>;

export type ScribeCode = (typeof SCRIBE_TAXONOMY_CODES)[number];

/**
 * Returns the allowlist for a code. Always appends the sentinel
 * `"other (type your own)"` so UI code can render a single list without
 * special-casing. The sentinel is a UI affordance only — when the author
 * picks it, the UI must collect a free-text replacement and commit that
 * string to `planted_errors[].subtype`.
 */
export function subtypesForCode(code: ScribeCode): string[] {
  return [...SCRIBE_SUBTYPES_BY_CODE[code], SCRIBE_SUBTYPE_OTHER];
}
