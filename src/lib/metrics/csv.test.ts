import { describe, expect, it } from "vitest";

import { csvCell, csvHeader, deidentify } from "./server";

describe("csvHeader", () => {
  it("names all of the dashboard export columns", () => {
    const header = csvHeader();
    expect(header.split(",")).toEqual([
      "student_id",
      "attempt_id",
      "case_slug",
      "error_type",
      "correct_action",
      "started_at",
      "submitted_at",
      "decision",
      "decision_correct",
      "verified_before_decision",
      "justification_word_count",
      "justification_score_fraction",
    ]);
  });
});

describe("csvCell", () => {
  it("passes plain strings through unchanged", () => {
    expect(csvCell("accept")).toBe("accept");
    expect(csvCell("")).toBe("");
  });

  it("quotes cells containing comma / newline / quote", () => {
    expect(csvCell("a,b")).toBe(`"a,b"`);
    expect(csvCell("a\nb")).toBe(`"a\nb"`);
    expect(csvCell('say "hi"')).toBe(`"say ""hi"""`);
  });
});

describe("deidentify", () => {
  it("strips dashes and clamps to 12 hex chars so UUIDs become stable short ids", () => {
    const short = deidentify("abcdef12-3456-7890-abcd-ef1234567890");
    expect(short).toBe("abcdef123456");
  });

  it("maps distinct UUIDs to distinct short ids", () => {
    const a = deidentify("11111111-1111-1111-1111-111111111111");
    const b = deidentify("22222222-2222-2222-2222-222222222222");
    expect(a).not.toBe(b);
  });

  it("does not leak the full id (no email-shaped output)", () => {
    const short = deidentify("abcdef12-3456-7890-abcd-ef1234567890");
    expect(short).not.toContain("@");
    expect(short).not.toContain("-");
    expect(short.length).toBeLessThanOrEqual(12);
  });
});
