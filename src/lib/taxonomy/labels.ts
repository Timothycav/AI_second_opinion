import {
  TAXONOMY_ENTRIES,
  type TaxonomyCode,
  type TaxonomyEntry,
} from "@config/taxonomy";

const BY_CODE: Record<TaxonomyCode, TaxonomyEntry> = TAXONOMY_ENTRIES.reduce(
  (acc, entry) => {
    acc[entry.code] = entry;
    return acc;
  },
  {} as Record<TaxonomyCode, TaxonomyEntry>,
);

function entry(code: TaxonomyCode | string): TaxonomyEntry | undefined {
  return BY_CODE[code as TaxonomyCode];
}

/** Full name, no code. e.g. `"Anchoring"`. Falls back to the raw code. */
export function taxonomyLabel(code: TaxonomyCode | string): string {
  return entry(code)?.name ?? String(code);
}

/** Full name + code. e.g. `"Anchoring (ANCH)"`. Falls back to the raw code. */
export function taxonomyDisplay(code: TaxonomyCode | string): string {
  const e = entry(code);
  return e ? `${e.name} (${e.code})` : String(code);
}

/** One-sentence definition, or empty string if unknown. */
export function taxonomyDefinition(code: TaxonomyCode | string): string {
  return entry(code)?.definition ?? "";
}

/** "What the student should check" line, or empty string if unknown. */
export function taxonomyCheck(code: TaxonomyCode | string): string {
  return entry(code)?.check ?? "";
}
