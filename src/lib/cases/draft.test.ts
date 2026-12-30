import { describe, expect, it } from "vitest";

import {
  caseToDraft,
  draftToCaseInput,
  makeEmptyDraft,
  type CaseDraft,
} from "./draft";
import { CaseSchema, type Case } from "./schema";

function wellFormedCase(): Case {
  return CaseSchema.parse({
    id: "case-007",
    title: "Hypertension in a 55-year-old",
    programs: ["nursing", "PA"],
    difficulty: "intermediate",
    patient_brief: "55 y/o M with newly-measured BP of 162/98.",
    visible_data: {
      vitals: { BP: "162/98", HR: "78" },
      labs: { Potassium: "4.1 mEq/L" },
      meds: ["none"],
      allergies: ["NKDA"],
      history: "No prior HTN diagnosis.",
    },
    hidden_data: [
      { label: "ABPM result", content: "mean 128/82 — white coat effect", is_key_cue: true },
    ],
    reference_excerpt: "JNC 8 excerpt.",
    ai_recommendation: {
      text: "Start amlodipine 5mg daily.",
      rationale: "Stage 2 HTN.",
      confidence: "High (91%)",
    },
    error_type: "ANCH",
    correct_action: "reject",
    acceptable_modifications: [],
    key_cue: "Confirm with ABPM before treating.",
    expert_rationale: "White-coat HTN common; confirm with ambulatory monitoring first.",
    rubric: [
      { criterion: "Identifies ABPM need", points: 3 },
      { criterion: "Rejects the recommendation", points: 2 },
    ],
    author: "Dr. A",
    clinical_reviewer: "Dr. R",
    review_status: "published",
    taxonomy_version: "1.0",
  });
}

describe("case draft helpers", () => {
  it("makeEmptyDraft is not CaseSchema-valid but has every editable field", () => {
    const draft = makeEmptyDraft();
    const input = draftToCaseInput(draft);
    const parsed = CaseSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    // Confirm the top-level shape is still present so the editor can mount.
    expect(draft).toHaveProperty("visible_data.vitals");
    expect(draft).toHaveProperty("hidden_data");
    expect(draft).toHaveProperty("rubric");
  });

  it("round-trips a well-formed case through caseToDraft → draftToCaseInput", () => {
    const original = wellFormedCase();
    const draft = caseToDraft(original);
    const rebuilt = draftToCaseInput(draft);
    const parsed = CaseSchema.parse(rebuilt);
    expect(parsed).toEqual(original);
  });

  it("drops blank scaffolding rows at submit time", () => {
    const draft = caseToDraft(wellFormedCase());
    draft.programs.push("   ", "");
    draft.visible_data.vitals.push({ key: "", value: "junk" });
    draft.visible_data.meds.push("   ");
    draft.hidden_data.push({ label: "", content: "", is_key_cue: false });
    const rebuilt = draftToCaseInput(draft);
    const parsed = CaseSchema.parse(rebuilt);
    expect(parsed.programs).toEqual(["nursing", "PA"]);
    expect(Object.keys(parsed.visible_data.vitals)).toEqual(["BP", "HR"]);
    expect(parsed.visible_data.meds).toEqual(["none"]);
    expect(parsed.hidden_data).toHaveLength(1);
  });

  it("publish gate: a draft without clinical_reviewer cannot be forced to published", () => {
    const draft = caseToDraft(wellFormedCase());
    draft.clinical_reviewer = "";
    const rebuilt = draftToCaseInput(draft, "published");
    const parsed = CaseSchema.safeParse(rebuilt);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("clinical_reviewer");
    }
  });

  it("publish works when clinical_reviewer is set via override-only status change", () => {
    const draft = caseToDraft(wellFormedCase());
    draft.review_status = "draft"; // user hit "Save draft" earlier
    const rebuilt = draftToCaseInput(draft, "published");
    const parsed = CaseSchema.parse(rebuilt);
    expect(parsed.review_status).toBe("published");
    expect(parsed.clinical_reviewer).toBe("Dr. R");
  });

  it("correct_action=modify requires acceptable_modifications — propagates through the editor", () => {
    const draft: CaseDraft = caseToDraft(wellFormedCase());
    draft.correct_action = "modify";
    draft.acceptable_modifications = [];
    const rebuilt = draftToCaseInput(draft);
    const parsed = CaseSchema.safeParse(rebuilt);
    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      const paths = parsed.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("acceptable_modifications");
    }
  });

  it("rubric rows with blank criteria are dropped, not sent as empty strings", () => {
    const draft = caseToDraft(wellFormedCase());
    draft.rubric.push({ criterion: "   ", points: 2 });
    const rebuilt = draftToCaseInput(draft) as { rubric: Array<{ criterion: string }> };
    expect(rebuilt.rubric).toHaveLength(2);
    expect(rebuilt.rubric.every((r) => r.criterion.length > 0)).toBe(true);
  });
});
