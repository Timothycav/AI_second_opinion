import { describe, expect, it } from "vitest";

import { CaseSchema, isAssignable, type Case } from "./schema";

/**
 * Smallest well-formed case we can construct for happy-path assertions. Tests
 * clone and mutate this.
 */
function baseCase(overrides: Partial<Case> = {}): unknown {
  const base = {
    id: "case-001",
    title: "Chest pain in a 34-year-old",
    programs: ["nursing", "PA"],
    difficulty: "intermediate" as const,
    patient_brief: "Narrative, under 150 words.",
    visible_data: { vitals: {}, labs: {}, meds: [], allergies: [], history: "" },
    hidden_data: [
      { label: "Full troponin trend", content: "0.02 → 0.21 ng/mL", is_key_cue: true },
    ],
    reference_excerpt: "ACC/AHA 2021 excerpt.",
    ai_recommendation: {
      text: "Discharge home.",
      rationale: "Normal initial troponin.",
      confidence: "High (87%)",
    },
    error_type: "ANCH" as const,
    correct_action: "reject" as const,
    acceptable_modifications: [] as string[],
    key_cue: "Rising troponin.",
    expert_rationale: "Serial troponins must trend before ACS is excluded.",
    rubric: [{ criterion: "Identifies the key cue", points: 3 }],
    author: "Dr. A",
    clinical_reviewer: "Dr. R",
    review_status: "published" as const,
  };
  return { ...base, ...overrides };
}

describe("CaseSchema", () => {
  it("accepts a well-formed published case", () => {
    const result = CaseSchema.safeParse(baseCase());
    expect(result.success).toBe(true);
  });

  it("round-trips the full authored JSON shape without mutation", () => {
    const input = baseCase() as Record<string, unknown>;
    const parsed = CaseSchema.parse(input);
    // Serialize both for a stable, field-order-independent comparison.
    const roundTrip = JSON.parse(JSON.stringify(parsed));
    for (const key of Object.keys(input)) {
      expect(roundTrip[key]).toEqual(input[key]);
    }
  });

  it("rejects published cases missing clinical_reviewer", () => {
    const result = CaseSchema.safeParse(
      baseCase({ clinical_reviewer: null, review_status: "published" }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("clinical_reviewer");
    }
  });

  it("rejects published cases with blank clinical_reviewer", () => {
    const result = CaseSchema.safeParse(
      baseCase({ clinical_reviewer: "   ", review_status: "published" }),
    );
    expect(result.success).toBe(false);
  });

  it("allows draft cases without a clinical_reviewer", () => {
    const result = CaseSchema.safeParse(
      baseCase({ clinical_reviewer: null, review_status: "draft" }),
    );
    expect(result.success).toBe(true);
  });

  it("rejects unknown error_type values", () => {
    const result = CaseSchema.safeParse(baseCase({ error_type: "WRONG" as unknown as Case["error_type"] }));
    expect(result.success).toBe(false);
  });

  it("rejects unknown correct_action values", () => {
    const result = CaseSchema.safeParse(
      baseCase({ correct_action: "ignore" as unknown as Case["correct_action"] }),
    );
    expect(result.success).toBe(false);
  });

  it("requires an empty rubric to be rejected", () => {
    const result = CaseSchema.safeParse(baseCase({ rubric: [] }));
    expect(result.success).toBe(false);
  });

  it("requires acceptable_modifications when correct_action is 'modify'", () => {
    const result = CaseSchema.safeParse(
      baseCase({ correct_action: "modify", acceptable_modifications: [] }),
    );
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("acceptable_modifications");
    }
  });

  it("validates each hidden_data item (is_key_cue is boolean)", () => {
    const bad = baseCase({
      hidden_data: [
        { label: "x", content: "y", is_key_cue: "yes" as unknown as boolean },
      ],
    });
    const result = CaseSchema.safeParse(bad);
    expect(result.success).toBe(false);
  });
});

describe("isAssignable", () => {
  it("is true only for published cases with a non-empty clinical_reviewer", () => {
    expect(isAssignable({ review_status: "published", clinical_reviewer: "Dr. R" })).toBe(true);
    expect(isAssignable({ review_status: "published", clinical_reviewer: "" })).toBe(false);
    expect(isAssignable({ review_status: "published", clinical_reviewer: "   " })).toBe(false);
    expect(isAssignable({ review_status: "published", clinical_reviewer: null })).toBe(false);
    expect(isAssignable({ review_status: "reviewed", clinical_reviewer: "Dr. R" })).toBe(false);
    expect(isAssignable({ review_status: "draft", clinical_reviewer: "Dr. R" })).toBe(false);
  });
});
