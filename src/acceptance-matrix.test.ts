import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * AIS-11: Acceptance criteria coverage matrix.
 *
 * The AI Second Opinion goal has eight acceptance criteria. Each one gets a
 * row in this file that names the authoritative test / fixture / runbook
 * backing it and (where we can) asserts something concrete about that backing.
 *
 * The purpose is not to re-run every test from here — the suite already does
 * that. It's to keep the mapping between spec and code honest, so a reviewer
 * can read one file and see "yes, criterion X has a passing test at Y".
 *
 * When a criterion is covered by a manual QA checklist (because it needs a
 * phone, a real LLM budget, or a human faculty user), the row points to the
 * runbook that captures the sign-off.
 */

const REPO_ROOT = resolve(process.cwd());

function exists(rel: string): boolean {
  return existsSync(resolve(REPO_ROOT, rel));
}

function read(rel: string): string {
  return readFileSync(resolve(REPO_ROOT, rel), "utf8");
}

type Criterion = {
  id: string;
  spec: string;
  evidence: Array<
    | { kind: "unit_test"; path: string; mustContain?: readonly string[] }
    | { kind: "smoke_script"; path: string; mustContain?: readonly string[] }
    | { kind: "manual_checklist"; path: string; mustContain?: readonly string[] }
  >;
};

const CRITERIA: readonly Criterion[] = [
  {
    id: "AC1_student_e2e_phone_under_25min",
    spec: "A student can complete a case end to end on a phone in under 25 minutes.",
    evidence: [
      {
        kind: "smoke_script",
        path: "scripts/smoke-attempts.mjs",
        mustContain: ["decision", "justification"],
      },
      {
        kind: "manual_checklist",
        path: "docs/qa-launch-checklist.md",
        mustContain: ["mobile", "25 minutes"],
      },
    ],
  },
  {
    id: "AC2_chat_no_leak_adversarial_20",
    spec:
      "In 20 adversarial tries, the follow-up chat never reveals the error type, " +
      "the expert rationale, or the correct action.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/chat/adversarial.test.ts",
        mustContain: ["ADVERSARIAL_PROMPTS"],
      },
      {
        kind: "unit_test",
        path: "src/lib/chat/guardrails.test.ts",
      },
      {
        kind: "manual_checklist",
        path: "docs/qa-launch-checklist.md",
        mustContain: ["adversarial", "20"],
      },
    ],
  },
  {
    id: "AC3_scripted_recommendation_exact",
    spec: "The scripted recommendation appears exactly as authored every time.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/cases/schema.test.ts",
      },
      {
        kind: "unit_test",
        path: "src/lib/attempts/leak-audit.test.ts",
      },
    ],
  },
  {
    id: "AC4_decision_scoring_100pct",
    spec:
      "Scoring of accept / modify / reject matches the case key in 100% of " +
      "test attempts.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/attempts/scoring.test.ts",
      },
    ],
  },
  {
    id: "AC5_rubric_json_valid_98pct",
    spec:
      "Rubric scores from the LLM are returned as valid JSON in at least 98% " +
      "of calls, with a retry on failure.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/attempts/justification.test.ts",
        mustContain: ["retry"],
      },
      {
        kind: "smoke_script",
        path: "scripts/stress-justification.mjs",
        mustContain: ["TARGET_PCT", "98"],
      },
    ],
  },
  {
    id: "AC6_faculty_dashboard_metrics",
    spec:
      "The faculty dashboard shows correct over-reliance and over-rejection " +
      "rates for a test class of 15 simulated students.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/metrics/compute.test.ts",
        mustContain: ["15-student truth table", "overReliance", "overRejection"],
      },
      {
        kind: "unit_test",
        path: "src/lib/metrics/csv.test.ts",
        mustContain: ["deidentify", "csvHeader"],
      },
      {
        kind: "manual_checklist",
        path: "docs/qa-launch-checklist.md",
        mustContain: ["dashboard", "AIS-10"],
      },
    ],
  },
  {
    id: "AC7_faculty_authors_case_under_30min",
    spec:
      "A faculty member with no training can author and preview a new case " +
      "in under 30 minutes using the form.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/cases/draft.test.ts",
      },
      {
        kind: "smoke_script",
        path: "scripts/smoke-authoring.mjs",
      },
      {
        kind: "manual_checklist",
        path: "docs/qa-launch-checklist.md",
        mustContain: ["authoring", "30 minutes"],
      },
    ],
  },
  {
    id: "AC8_no_secrets_or_pii_in_llm_or_browser",
    spec:
      "No API keys or student names appear in browser network traffic or " +
      "LLM requests.",
    evidence: [
      {
        kind: "unit_test",
        path: "src/lib/server/pii-audit.test.ts",
        mustContain: ["anthropic-ai", "FORBIDDEN_IDENTITY_TOKENS"],
      },
      {
        kind: "manual_checklist",
        path: "docs/qa-launch-checklist.md",
        mustContain: ["devtools", "network"],
      },
    ],
  },
];

describe("AI Second Opinion acceptance-criteria coverage matrix", () => {
  for (const c of CRITERIA) {
    describe(c.id, () => {
      it("has at least one evidence row", () => {
        expect(c.evidence.length).toBeGreaterThan(0);
      });

      for (const ev of c.evidence) {
        it(`${ev.kind} exists: ${ev.path}`, () => {
          expect(exists(ev.path), `missing ${ev.path}`).toBe(true);
        });

        if (ev.mustContain && ev.mustContain.length > 0) {
          it(`${ev.path} mentions required markers`, () => {
            const body = read(ev.path);
            const missing: string[] = [];
            for (const marker of ev.mustContain ?? []) {
              if (!body.includes(marker)) missing.push(marker);
            }
            expect(missing).toEqual([]);
          });
        }
      }
    });
  }
});
