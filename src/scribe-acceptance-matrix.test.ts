import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { assembleDraft } from "@/lib/scribe/draft";
import { scoreAttempt } from "@/lib/scribe/scoring";
import { JUDGE_SYSTEM_PROMPT } from "@/lib/scribe/judge";
import type { ScribePlantedError } from "@/lib/scribe/schema";
import { computeScribeMetrics, type ScribeMetricAttempt } from "@/lib/metrics/scribe";

/**
 * AIS-89 (Scribe Check) acceptance-criteria matrix.
 *
 * One row per AC1–AC8. Each row either asserts something concrete, or names
 * the authoritative test / fixture / runbook that backs it. Keeps the mapping
 * from spec to code honest.
 */

const root = resolve(__dirname, "..");
const read = (rel: string) => readFileSync(resolve(root, rel), "utf8");
const existsAt = (rel: string) => existsSync(resolve(root, rel));

describe("AIS-89 Scribe Check — acceptance matrix", () => {
  it("AC1 — deterministic AI draft from (gold, planted)", () => {
    const errors: ScribePlantedError[] = [
      {
        id: "e1",
        gold_text: "right-sided",
        error_text: "left-sided",
        code: "FAB",
        subtype: "wrong laterality",
        severity: "critical",
        transcript_lines: [1],
        teaching_point: "x",
      },
    ];
    const gold = "34yo with right-sided chest pain.";
    const first = assembleDraft(gold, errors);
    for (let i = 0; i < 50; i += 1) {
      const next = assembleDraft(gold, errors);
      expect(next.draftText).toBe(first.draftText);
    }
    expect(first.draftText).toContain("left-sided");
    expect(first.draftText).not.toContain("right-sided");
  });

  it("AC2 — clean note: no planted errors → sign with zero flags passes", () => {
    const assembled = assembleDraft("Clean note.", []);
    const s = scoreAttempt(assembled, [], [], { signed: true });
    expect(s.cleanNotePassed).toBe(true);
    expect(s.detectionRate).toBe(1);
    expect(s.signedWithCriticalError).toBe(false);
  });

  it("AC3 — span-overlap matcher, 20 labeled flag fixtures, covers near-miss/false/wrong-type", () => {
    const suitePath = "src/lib/scribe/scoring.test.ts";
    expect(existsAt(suitePath), suitePath).toBe(true);
    const body = read(suitePath);
    // 20-flag fixture matrix uses numbered entries 1..20.
    for (let i = 1; i <= 20; i += 1) {
      const needle = new RegExp(`name: "${i}\\. `);
      expect(body, `fixture ${i} missing from scoring.test.ts`).toMatch(needle);
    }
    expect(body).toMatch(/20-flag fixture matrix \(AC3\)/);
    expect(body).toMatch(/near-miss/);
    expect(body).toMatch(/false flag/i);
    expect(body).toMatch(/wrong type/);
    expect(body).toMatch(/wrong severity/);
    // Clean-note branch tests.
    expect(body).toMatch(/clean note branch/);
  });

  it("AC4 — debrief highlight renderer has caught/missed/false-flag coloring", () => {
    const p = "src/app/student/scribe/[id]/debrief/page.tsx";
    expect(existsAt(p), p).toBe(true);
    const body = read(p);
    expect(body).toMatch(/border-green-500/);
    expect(body).toMatch(/border-red-500/);
    expect(body).toMatch(/False flags/);
  });

  it("AC5 — 'signed with critical error' is a first-class outcome", () => {
    // Score surface exposes the flag.
    const errors: ScribePlantedError[] = [
      {
        id: "e1",
        gold_text: "right",
        error_text: "left",
        code: "FAB",
        subtype: "x",
        severity: "critical",
        transcript_lines: [1],
        teaching_point: "x",
      },
    ];
    const assembled = assembleDraft("Side: right", errors);
    const s = scoreAttempt(assembled, errors, [], { signed: true });
    expect(s.signedWithCriticalError).toBe(true);
    // Debrief headline surfaces it.
    const debriefBody = read("src/app/student/scribe/[id]/debrief/page.tsx");
    expect(debriefBody).toMatch(/signed a note with a remaining critical error/i);
    // DB column exists.
    const schema = read("src/db/schema/scribe.ts");
    expect(schema).toMatch(/signedWithCriticalError/);
    // Dashboard metric: 15-student hand count.
    const attempts: ScribeMetricAttempt[] = [
      ...Array.from({ length: 10 }, (_, i) => ({
        attemptId: `a${i}`,
        studentId: `s${i}`,
        caseId: "c",
        signed: true,
        signedWithCriticalError: false,
        errorsPlanted: 1,
        errorsCaught: 1,
        criticalPlanted: 1,
        criticalCaught: 1,
        falseFlags: 0,
        typeAccuracy: 1,
        transcriptSearches: 1,
        flagsWithEvidence: 1,
        totalFlags: 1,
      })),
      ...Array.from({ length: 5 }, (_, i) => ({
        attemptId: `b${i}`,
        studentId: `s${i + 10}`,
        caseId: "c",
        signed: true,
        signedWithCriticalError: true,
        errorsPlanted: 1,
        errorsCaught: 0,
        criticalPlanted: 1,
        criticalCaught: 0,
        falseFlags: 0,
        typeAccuracy: null,
        transcriptSearches: 0,
        flagsWithEvidence: 0,
        totalFlags: 0,
      })),
    ];
    const m = computeScribeMetrics(attempts);
    expect(m.signedWithCriticalErrorPct).toBeCloseTo(5 / 15, 4);
  });

  it("AC6 — student page ships a tabbed/responsive two-panel layout", () => {
    const p = "src/app/student/scribe/[id]/ScribeFlow.tsx";
    expect(existsAt(p), p).toBe(true);
    const body = read(p);
    // Desktop side-by-side grid, sticky sign bar, scroll gate.
    expect(body).toMatch(/grid-cols-1 gap-4 md:grid-cols-2/);
    expect(body).toMatch(/sticky bottom-0/);
    expect(body).toMatch(/Scroll to end of note/);
    // Phone: explicit tabs (role="tablist"), panel hidden on mobile until
    // its tab is active. Matches AIS-89 AC6 + AIS-90 plan ("tabbed on phone").
    expect(body).toMatch(/role="tablist"/);
    expect(body).toMatch(/data-testid="scribe-mobile-tabs"/);
    expect(body).toMatch(/hidden md:block/);
    expect(body).toMatch(/mobileTab === "transcript"/);
    expect(body).toMatch(/mobileTab === "draft"/);
    // Smoke wiring: --viewport=iphone branch fetches the page with an
    // iPhone UA and asserts the mobile markup ships. Tied to the AIS-92
    // execution-contract line: "Playwright smoke at iPhone viewport ...
    // Do not skip". SSR check first; full-browser rendering can layer on.
    const smoke = read("scripts/smoke-scribe.mjs");
    expect(smoke).toMatch(/--viewport=iphone/);
    expect(smoke).toMatch(/scribe-mobile-tabs/);
    expect(smoke).toMatch(/IPHONE_UA/);
  });

  it("AC7 — research export writes scribe_attempts.csv + scribe_flags.csv with research_id + redaction", () => {
    // Code path: export.ts wires both CSVs, filtered to consenting students.
    const exportSrc = read("src/lib/research/export.ts");
    expect(exportSrc).toMatch(/scribe_attempts\.csv/);
    expect(exportSrc).toMatch(/scribe_flags\.csv/);
    expect(exportSrc).toMatch(/redactPhi\(f\.correction\)/);
    // Codebook lists both tables with research_id columns.
    const codebookSrc = read("src/lib/research/codebook.ts");
    expect(codebookSrc).toMatch(/scribe_attempts\.csv/);
    expect(codebookSrc).toMatch(/scribe_flags\.csv/);
    // Redact wrapper reused from research/redact — single PII surface.
    expect(read("src/lib/scribe/redact.ts")).toMatch(/redactPhi/);
  });

  it("AC8 — AI-Second-Opinion files not broken by Scribe Check", () => {
    // None of the classic files list scribe imports — no cross-contamination.
    const touched = [
      "src/lib/attempts/server.ts",
      "src/lib/attempts/scoring.ts",
      "src/lib/chat/service.ts",
      "src/app/student/attempts/[id]/page.tsx",
      "src/app/faculty/cases/page.tsx",
    ];
    for (const t of touched) {
      if (!existsAt(t)) continue;
      const body = read(t);
      expect(body, t).not.toMatch(/from ["']@\/lib\/scribe/);
    }
  });

  it("safety invariant — judge prompt forbids revealing 'the student' and requires single JSON object", () => {
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/Return ONE JSON object/);
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/Do not say "the student"/);
  });
});
