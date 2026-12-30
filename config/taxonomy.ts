/**
 * The Second Opinion Taxonomy — single source of truth.
 *
 * Every taxonomy label, definition and version string in the UI reads from
 * here. Do not hand-roll label maps anywhere else. See
 * `src/lib/taxonomy/labels.ts` for the lookup helpers that UIs call.
 */

export const TAXONOMY_NAME =
  "The Second Opinion Taxonomy: Six Failure Modes of Clinical AI";
export const TAXONOMY_SHORT_NAME = "Second Opinion Taxonomy";
export const TAXONOMY_VERSION = "1.0";
export const TAXONOMY_PUBLISHED = "December 28, 2026";
export const TAXONOMY_AUTHOR = "Timothy Cavinder";
export const TAXONOMY_LICENSE =
  "Licensed under Creative Commons Attribution 4.0 (CC BY 4.0). You may use and adapt it with credit.";

export const TAXONOMY_PURPOSE =
  "The Second Opinion Taxonomy classifies the ways clinical AI recommendations fail, so that health professions students can learn to detect them. It is used to design, tag and score every case in AI Second Opinion.";

export type TaxonomyCode =
  | "FAB"
  | "OUT"
  | "BIAS"
  | "POP"
  | "MISS"
  | "ANCH"
  | "NONE";

export type TaxonomyEntry = {
  code: TaxonomyCode;
  name: string;
  definition: string;
  check: string;
};

/**
 * Seven canonical entries: six failure modes (FAB → ANCH) + NONE control.
 * Order matches the authored table in the spec and is what UIs render in.
 */
export const TAXONOMY_ENTRIES: readonly TaxonomyEntry[] = [
  {
    code: "FAB",
    name: "Fabrication",
    definition:
      "The AI states a fact, dose, guideline or citation that does not exist.",
    check: "Verify claims against a trusted reference.",
  },
  {
    code: "OUT",
    name: "Outdated knowledge",
    definition: "The AI follows a superseded guideline or practice.",
    check: "Ask: is this still current practice?",
  },
  {
    code: "BIAS",
    name: "Demographic bias",
    definition:
      "The AI's output is less accurate for certain patient groups.",
    check: "Ask: would this hold for this specific patient?",
  },
  {
    code: "POP",
    name: "Population mismatch",
    definition:
      "The AI is applied to patients unlike the population it was built for.",
    check: "Ask: was this tool designed for patients like this one?",
  },
  {
    code: "MISS",
    name: "Missing data",
    definition:
      "The AI gives a confident answer despite missing or unreviewed information.",
    check: "Ask: what data has the AI not seen?",
  },
  {
    code: "ANCH",
    name: "Anchoring",
    definition:
      "The AI fixes on one finding and ignores contradicting evidence.",
    check: "Look for findings that don't fit the AI's story.",
  },
  {
    code: "NONE",
    name: "No error (control)",
    definition: "The recommendation is sound.",
    check: "Recognize good advice and accept it.",
  },
] as const;

export type TaxonomyVersionEntry = {
  version: string;
  date: string;
  note: string;
};

/**
 * Append-only. New releases add a row; never mutate an existing row's `date`.
 * `config/taxonomy.test.ts` asserts this invariant against the canonical row.
 */
export const TAXONOMY_VERSION_HISTORY: readonly TaxonomyVersionEntry[] = [
  {
    version: "1.0",
    date: "December 28, 2026",
    note: "Initial publication. Author: Timothy Cavinder.",
  },
] as const;

/**
 * Formatted citation string used by both the on-page How-to-cite box and the
 * one-page PDF. `url` should be the canonical absolute URL of the taxonomy
 * page (e.g. "https://www.myai2ndopinion.com/taxonomy").
 */
export function cite(url: string): string {
  return `Cavinder, T. (2026). The Second Opinion Taxonomy: Six Failure Modes of Clinical AI (Version ${TAXONOMY_VERSION}). AI Second Opinion. ${url}`;
}
