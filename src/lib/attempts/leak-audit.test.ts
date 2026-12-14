import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Leak-proofing audit (AIS-8 acceptance criterion).
 *
 * Fail the build if a student-facing surface starts rendering or serializing
 * any of the debrief-only fields BEFORE the attempt is submitted. We do this
 * with a repo-level content check rather than a runtime test because the
 * fields live in server components / strings that are hard to mock without
 * reconstructing the whole Next.js render stack.
 *
 * If a new student route needs to touch these fields intentionally, add it
 * to KNOWN_POST_SUBMIT_FILES (the file is still gated on `submittedAt`).
 */

const FORBIDDEN_FIELDS = [
  "error_type",
  "expert_rationale",
  "correct_action",
  "acceptable_modifications",
  "key_cue",
  "is_key_cue",
  "rubric",
] as const;

/**
 * Files where mentions are allowed because they're:
 *   (a) the debrief itself (guarded by `if (!attempt.submittedAt) redirect(...)`)
 *   (b) doc comments calling out what is intentionally stripped from the page
 */
const KNOWN_POST_SUBMIT_FILES = [
  "src/app/student/attempts/[id]/debrief/page.tsx",
];

/**
 * Pre-submit student surfaces. We assert each file CONTAINS NONE of the
 * forbidden tokens outside of a commented-out context.
 *
 * `page.tsx` is allowed to *mention* the fields only in a block comment that
 * documents what's stripped — the source has a doc block for this reason,
 * and we check for actual `fullCase.<field>` property reads below.
 */
const PRE_SUBMIT_FILES = [
  "src/app/student/page.tsx",
  "src/app/student/attempts/[id]/page.tsx",
  "src/app/student/attempts/[id]/AttemptFlow.tsx",
];

function readRepoFile(relPath: string): string {
  const abs = resolve(process.cwd(), relPath);
  return readFileSync(abs, "utf8");
}

/** Strip // line comments and /* block comments *\/ so comments do not count. */
function stripComments(source: string): string {
  // Remove block comments (non-greedy).
  let out = source.replace(/\/\*[\s\S]*?\*\//g, "");
  // Remove line comments.
  out = out.replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  return out;
}

describe("debrief fields are never accessed on pre-submit student surfaces", () => {
  for (const relPath of PRE_SUBMIT_FILES) {
    it(`${relPath} does not read any forbidden field in executable code`, () => {
      const raw = readRepoFile(relPath);
      const code = stripComments(raw);
      const hits: Array<{ field: string; sample: string }> = [];
      for (const field of FORBIDDEN_FIELDS) {
        // Match reads like `.error_type`, `["error_type"]`, or `error_type:` in an
        // object literal (the object literal case is how the server would
        // forward a field). Does NOT match `error_type` in a bare string.
        const dotRead = new RegExp(`\\.${field}\\b`);
        const bracketRead = new RegExp(`\\[["']${field}["']\\]`);
        const objLiteral = new RegExp(`(?:^|[\\{,\\s])${field}\\s*:`, "m");
        if (dotRead.test(code) || bracketRead.test(code) || objLiteral.test(code)) {
          hits.push({ field, sample: relPath });
        }
      }
      expect(hits).toEqual([]);
    });
  }

  it("includes the debrief page in KNOWN_POST_SUBMIT_FILES (sanity)", () => {
    const code = readRepoFile(KNOWN_POST_SUBMIT_FILES[0] as string);
    expect(code).toMatch(/submittedAt/);
    expect(code).toMatch(/redirect\(/);
  });
});
