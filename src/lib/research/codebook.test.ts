import { describe, expect, it } from "vitest";

import { CODEBOOK, CODEBOOK_VERSION, renderCodebookMarkdown } from "./codebook";

describe("research codebook", () => {
  it("documents the AI-SO + Scribe CSVs (plus summary)", () => {
    const files = CODEBOOK.map((t) => t.file).sort();
    expect(files).toEqual([
      "attempts.csv",
      "case_sets.csv",
      "cases.csv",
      "courses.csv",
      "events.csv",
      "scribe_attempts.csv",
      "scribe_cases.csv",
      "scribe_flags.csv",
      "summary.csv",
      "users.csv",
    ]);
  });

  it("scribe_attempts.csv uses research_id, never a raw student id", () => {
    const table = CODEBOOK.find((t) => t.file === "scribe_attempts.csv")!;
    const colNames = table.columns.map((c) => c.name);
    expect(colNames).toContain("research_id");
    expect(colNames).not.toContain("student_id");
    expect(colNames).not.toContain("user_id");
    expect(colNames).not.toContain("email");
  });

  it("scribe_flags.csv uses research_id, never a raw student id", () => {
    const table = CODEBOOK.find((t) => t.file === "scribe_flags.csv")!;
    const colNames = table.columns.map((c) => c.name);
    expect(colNames).toContain("research_id");
    expect(colNames).not.toContain("student_id");
    expect(colNames).not.toContain("email");
  });

  it("every table has at least one column", () => {
    for (const t of CODEBOOK) {
      expect(t.columns.length).toBeGreaterThan(0);
    }
  });

  it("attempts.csv names the research_id column (no student_id/email/login)", () => {
    const table = CODEBOOK.find((t) => t.file === "attempts.csv")!;
    const colNames = table.columns.map((c) => c.name);
    expect(colNames).toContain("research_id");
    expect(colNames).not.toContain("student_id");
    expect(colNames).not.toContain("email");
    expect(colNames).not.toContain("user_id");
    expect(colNames).not.toContain("login");
  });

  it("renders a markdown codebook with the version + course header", () => {
    const md = renderCodebookMarkdown({
      exportedAt: new Date("2026-12-30T10:00:00Z"),
      courseId: "abcd1234",
      termLabel: "Fall 2027",
      program: "PharmD",
      level: "P2",
      irbProtocolNumber: "IRB-2027-001",
    });
    expect(md).toContain(`Codebook version: ${CODEBOOK_VERSION}`);
    expect(md).toContain("Fall 2027");
    expect(md).toContain("PharmD");
    expect(md).toContain("IRB-2027-001");
    expect(md).toContain("`attempts.csv`");
    expect(md).toContain("`research_id`");
  });

  it("omits missing optional header lines cleanly", () => {
    const md = renderCodebookMarkdown({
      exportedAt: new Date("2026-12-30T10:00:00Z"),
      courseId: "abcd1234",
      termLabel: null,
      program: null,
      level: null,
      irbProtocolNumber: null,
    });
    expect(md).not.toContain("Term:");
    expect(md).not.toContain("Program:");
    expect(md).not.toContain("Level:");
    expect(md).not.toContain("IRB protocol:");
  });
});
