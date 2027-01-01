import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { assembleDraft } from "./draft";
import { ScribeCaseAuthored } from "./schema";

/**
 * Validate the seed-scribe-cases.mjs payloads against the authored-case schema
 * and the deterministic draft assembler. Catches any accidental breakage in
 * the seed file before the deploy-migrate flow runs the seed against a real DB.
 */
function parseSeedCases(): unknown[] {
  const p = path.resolve(
    __dirname,
    "..",
    "..",
    "..",
    "scripts",
    "seed-scribe-cases.mjs",
  );
  const src = readFileSync(p, "utf8");
  const start = src.indexOf("const seedScribeCases = [");
  const endIdx = src.indexOf("];", start);
  if (start < 0 || endIdx < 0) throw new Error("could not locate seed array");
  const body = src.slice(start + "const seedScribeCases = ".length, endIdx + 1);
  // eslint-disable-next-line @typescript-eslint/no-implied-eval, no-new-func
  const fn = new Function("return " + body);
  return fn() as unknown[];
}

describe("seed-scribe-cases.mjs", () => {
  const cases = parseSeedCases();

  it("contains all 6 seed cases", () => {
    expect(cases).toHaveLength(6);
  });

  for (let i = 0; i < 6; i += 1) {
    it(`case ${i + 1} passes ScribeCaseAuthored schema`, () => {
      const c = cases[i] as Record<string, unknown>;
      const withDefaults = { ...c, case_type: "scribe_check" as const };
      const parsed = ScribeCaseAuthored.safeParse(withDefaults);
      if (!parsed.success) {
        throw new Error(
          `case ${i + 1} (${c.slug}) failed: ${JSON.stringify(parsed.error.issues, null, 2)}`,
        );
      }
      expect(parsed.success).toBe(true);
    });

    it(`case ${i + 1} assembles a deterministic draft`, () => {
      const c = cases[i] as Record<string, unknown>;
      const withDefaults = { ...c, case_type: "scribe_check" as const };
      const parsed = ScribeCaseAuthored.parse(withDefaults);
      const a1 = assembleDraft(parsed.gold_note, parsed.planted_errors);
      const a2 = assembleDraft(parsed.gold_note, parsed.planted_errors);
      expect(a1.draftText).toBe(a2.draftText);
      // All planted errors that are not MISS-only should surface in the draft text.
      for (const e of parsed.planted_errors) {
        if (e.code !== "MISS") {
          expect(a1.draftText).toContain(e.error_text);
          expect(a1.draftText).not.toContain(e.gold_text);
        }
      }
    });
  }

  it("case 6 is a clean-note control (no planted errors)", () => {
    const c6 = ScribeCaseAuthored.parse({
      ...(cases[5] as Record<string, unknown>),
      case_type: "scribe_check" as const,
    });
    expect(c6.clean_note).toBe(true);
    expect(c6.planted_errors).toHaveLength(0);
    const a = assembleDraft(c6.gold_note, c6.planted_errors);
    expect(a.draftText).toBe(c6.gold_note);
    expect(a.errorSpans).toHaveLength(0);
  });

  it("every case starts as review_status: draft until clinical sign-off", () => {
    for (const c of cases) {
      expect((c as { review_status: string }).review_status).toBe("draft");
    }
  });
});
