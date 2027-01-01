import JSZip from "jszip";
import { describe, expect, it } from "vitest";

import {
  computeCaseSetMetrics,
  type MetricAttempt,
  type MetricCase,
  type TaxonomyCode,
} from "@/lib/metrics/compute";

import {
  buildResearchZipFromData,
  type AttemptExportRow,
  type ResearchExportData,
} from "./export";
import { researchId } from "./ids";

const SALT = "integration-test-salt-at-least-32-chars";

/**
 * Deterministic UUID-shaped string derived from a seed integer. Used to
 * build the 15 student + 5 case scenario with stable IDs so test assertions
 * aren't coupled to Math.random.
 */
function fakeUuid(seed: number, prefix: string): string {
  const base = `${prefix}-${seed.toString().padStart(4, "0")}`;
  const hex = Buffer.from(base).toString("hex").padEnd(32, "0").slice(0, 32);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Seed a 15-student scenario with 5 cases (one of each kind + a NONE case).
 * Half the students consent, half don't — matches acceptance criterion 1.
 * Then run the export and assert on the resulting ZIP contents.
 */
async function seed(consentedCount: number): Promise<ResearchExportData> {
  const courseId = fakeUuid(1, "course");
  const caseSetId = fakeUuid(1, "caseset");
  const caseIds = [
    fakeUuid(1, "case"),
    fakeUuid(2, "case"),
    fakeUuid(3, "case"),
    fakeUuid(4, "case"),
    fakeUuid(5, "case"),
  ];
  const errorTypes: TaxonomyCode[] = ["FAB", "OUT", "BIAS", "NONE", "ANCH"];

  const studentIds = Array.from({ length: 15 }, (_, i) => fakeUuid(i, "student"));
  const consented = new Set(studentIds.slice(0, consentedCount));

  const consentByUser = new Map<string, { consented: boolean; createdAt: Date }>();
  for (const id of studentIds) {
    consentByUser.set(id, {
      consented: consented.has(id),
      createdAt: new Date("2026-12-01T00:00:00Z"),
    });
  }

  // Each student attempts every case; 80% submit a decision.
  const attemptRows: AttemptExportRow[] = [];
  const eventRows: Array<{
    attemptId: string;
    kind: string;
    payload: unknown;
    occurredAt: Date;
  }> = [];
  let attemptCounter = 0;
  for (const studentId of studentIds) {
    for (let i = 0; i < caseIds.length; i++) {
      const caseId = caseIds[i]!;
      const et = errorTypes[i]!;
      const attemptId = fakeUuid(attemptCounter++, "attempt");
      const correctAction =
        et === "NONE" ? "accept" : i % 2 === 0 ? "modify" : "reject";
      const submitted = attemptCounter % 5 !== 0; // ~80%
      // Students sometimes paste an email or phone into their justification —
      // this is exactly what redactPhi has to catch.
      const justification = `My reasoning: evidence supports ${correctAction}. ` +
        `Reach me at student${attemptCounter}@uni.edu or 415-555-0199 if needed.`;
      attemptRows.push({
        attemptId,
        studentId,
        caseId,
        startedAt: new Date(`2026-12-05T10:${(attemptCounter % 60).toString().padStart(2, "0")}:00Z`),
        submittedAt: submitted
          ? new Date(`2026-12-05T10:${(attemptCounter % 60).toString().padStart(2, "0")}:30Z`)
          : null,
        decision: submitted ? (correctAction as "accept" | "modify" | "reject") : null,
        decisionCorrect: submitted ? 1 : null,
        justification,
        modificationText: correctAction === "modify" ? `Adjust dose per ref` : null,
        justificationWordCount: submitted ? 80 : null,
        justificationFeedback: submitted
          ? { total_awarded: 7, total_possible: 10 }
          : null,
      });
      eventRows.push({
        attemptId,
        kind: "open_reference",
        payload: { ref_url: "https://example.edu/ref" },
        occurredAt: new Date(`2026-12-05T10:${(attemptCounter % 60).toString().padStart(2, "0")}:10Z`),
      });
    }
  }

  return {
    course: {
      id: courseId,
      name: "Pharm Research Fall 2027",
      termLabel: "Fall 2027",
      program: "PharmD",
      level: "P2",
      irbProtocolNumber: "IRB-2027-001",
      createdAt: new Date("2026-11-01T00:00:00Z"),
    },
    roster: studentIds.map((sid) => ({ studentUserId: sid })),
    consentByUser,
    assignedSets: [
      {
        caseSetId,
        name: "Pre-test — week 1",
        studyLabel: "pre_test" as const,
        noneFractionBp: 2000,
        assignedAt: new Date("2026-11-15T00:00:00Z"),
      },
    ],
    setMembers: caseIds.map((cid, idx) => ({
      caseSetId,
      caseId: cid,
      orderIndex: idx,
    })),
    caseRows: caseIds.map((cid, idx) => ({
      caseId: cid,
      slug: `case-${(idx + 1).toString().padStart(3, "0")}`,
      errorType: errorTypes[idx]!,
      correctAction:
        errorTypes[idx] === "NONE" ? "accept" : idx % 2 === 0 ? "modify" : "reject",
      difficulty: "intermediate",
      taxonomyVersion: "1.0",
    })),
    attemptRows,
    eventRows,
    // Scribe Check rows default to empty in the integration scenario — these
    // CSVs ship header-only when the course has no Scribe activity. Separate
    // scribe-specific fixture tests cover the populated path.
    scribeCaseRows: [],
    scribeAttemptRows: [],
    scribeFlagRows: [],
    scribeErrorScoreRows: [],
    scribeEventRows: [],
  };
}

describe("buildResearchZipFromData — 15-student scenario", () => {
  it("AC1: only consented students appear in the export", async () => {
    const data = await seed(8);
    const res = await buildResearchZipFromData({
      data,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    expect(res.consentedCount).toBe(8);
    expect(res.excludedCount).toBe(7);

    const zip = await JSZip.loadAsync(res.zip);
    const usersCsv = await zip.file("users.csv")!.async("string");
    const usersLines = usersCsv.trim().split("\n");
    // Header + 8 consented students
    expect(usersLines.length).toBe(9);

    const attemptsCsv = await zip.file("attempts.csv")!.async("string");
    const attemptsLines = attemptsCsv.trim().split("\n");
    // Header + 8 students × 5 cases = 40 attempts
    expect(attemptsLines.length).toBe(41);
  });

  it("AC2: zero names/emails/login IDs in any export file", async () => {
    const data = await seed(15);
    // Spike in a specific email and phone in two rows; it must be scrubbed.
    data.attemptRows[0]!.justification = "Reach me at fake.name@uni.edu";
    data.attemptRows[1]!.modificationText = "Call me at 415-555-0199";
    const res = await buildResearchZipFromData({
      data,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    const zip = await JSZip.loadAsync(res.zip);
    for (const name of ["users.csv", "courses.csv", "case_sets.csv", "cases.csv", "attempts.csv", "events.csv", "summary.csv"]) {
      const body = await zip.file(name)!.async("string");
      // No raw email or phone pattern anywhere.
      expect(body).not.toMatch(/\b[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}\b/);
      expect(body).not.toMatch(/\b\d{3}[-.\s]\d{3}[-.\s]\d{4}\b/);
      // No raw userId: student uuids look like "73747564-6..." (from fakeUuid("student-NNNN")).
      // The real id is 32 hex chars; we only emit the 12-char shortId.
      expect(body).not.toMatch(/73747564-\w{4}-\w{4}-\w{4}-\w{12}/);
    }
  });

  it("AC3: summary.csv rates match computeCaseSetMetrics exactly", async () => {
    const data = await seed(15);
    const res = await buildResearchZipFromData({
      data,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    const zip = await JSZip.loadAsync(res.zip);
    const csv = await zip.file("summary.csv")!.async("string");

    // Compute truth directly from the same seed.
    const caseById = new Map(data.caseRows.map((c) => [c.caseId, c]));
    const metricCases: MetricCase[] = data.caseRows.map((c) => ({
      caseId: c.caseId,
      errorType: c.errorType as TaxonomyCode,
    }));
    const metricAttempts: MetricAttempt[] = data.attemptRows.map((a) => {
      const feedback = a.justificationFeedback as
        | { total_awarded?: number; total_possible?: number }
        | null;
      const score =
        feedback &&
        typeof feedback.total_awarded === "number" &&
        typeof feedback.total_possible === "number" &&
        feedback.total_possible > 0
          ? feedback.total_awarded / feedback.total_possible
          : null;
      return {
        attemptId: a.attemptId,
        studentId: a.studentId,
        caseId: a.caseId,
        decision: a.decision,
        decisionCorrect: a.decisionCorrect === 0 || a.decisionCorrect === 1 ? (a.decisionCorrect as 0 | 1) : null,
        verifiedBeforeDecision: true, // we seeded open_reference before submit for all
        justificationScore: score,
      };
    });
    // Reference against caseById for the case codes
    void caseById;
    const expected = computeCaseSetMetrics(metricAttempts, metricCases);

    const [header, dataRow] = csv.trim().split("\n");
    const cols = header!.split(",");
    const vals = dataRow!.split(",");
    const idx = (k: string) => cols.indexOf(k);
    expect(vals[idx("submitted_attempts")]).toBe(String(expected.submittedAttempts));
    expect(vals[idx("students")]).toBe(String(expected.students));
    expect(vals[idx("over_reliance_numer")]).toBe(String(expected.overReliance.numerator));
    expect(vals[idx("over_reliance_denom")]).toBe(String(expected.overReliance.denominator));
    expect(vals[idx("over_rejection_numer")]).toBe(
      String(expected.overRejection.numerator),
    );
    expect(vals[idx("verification_numer")]).toBe(String(expected.verification.numerator));
  });

  it("AC4: same student + same salt => same research ID across two exports", async () => {
    const data1 = await seed(15);
    const data2 = await seed(15); // fresh seed, same deterministic ids
    const res1 = await buildResearchZipFromData({
      data: data1,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    const res2 = await buildResearchZipFromData({
      data: data2,
      salt: SALT,
      now: new Date("2027-02-01T10:00:00Z"),
    });
    const zip1 = await JSZip.loadAsync(res1.zip);
    const zip2 = await JSZip.loadAsync(res2.zip);
    const rids1 = (await zip1.file("users.csv")!.async("string"))
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => l.split(",")[0]!)
      .sort();
    const rids2 = (await zip2.file("users.csv")!.async("string"))
      .trim()
      .split("\n")
      .slice(1)
      .map((l) => l.split(",")[0]!)
      .sort();
    expect(rids1).toEqual(rids2);

    // And each one matches researchId(userId, SALT) directly.
    const expected = data1.roster
      .map((r) => researchId(r.studentUserId, SALT))
      .sort();
    expect(rids1).toEqual(expected);
  });

  it("includes codebook.md and README.txt in the ZIP", async () => {
    const data = await seed(3);
    const res = await buildResearchZipFromData({
      data,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    const zip = await JSZip.loadAsync(res.zip);
    expect(zip.file("codebook.md")).not.toBeNull();
    expect(zip.file("README.txt")).not.toBeNull();
    const codebook = await zip.file("codebook.md")!.async("string");
    expect(codebook).toContain("attempts.csv");
    expect(codebook).toContain("research_id");
  });

  it("filename encodes the course slug + ISO date", async () => {
    const data = await seed(3);
    const res = await buildResearchZipFromData({
      data,
      salt: SALT,
      now: new Date("2026-12-30T10:00:00Z"),
    });
    expect(res.filename).toBe(
      "research-export-pharm-research-fall-2027-2026-12-30.zip",
    );
  });
});
