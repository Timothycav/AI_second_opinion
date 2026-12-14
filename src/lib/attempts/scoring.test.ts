import { describe, expect, it } from "vitest";

import { scoreDecision, type DecisionScoreInput, type DecisionScoreResult } from "./scoring";

/**
 * Fixture table — ≥20 cases. Issue AIS-8 success criterion requires 100% match
 * against test keys. Adding a row here is the right place to pin new edge
 * cases as we discover them.
 *
 * Covers:
 *   - All 9 (decision × correct_action) combinations for accept/modify/reject
 *   - Modify-correct with matching text (exact, cased, whitespace noise)
 *   - Modify-correct with non-matching text
 *   - Modify-correct with empty / whitespace-only text
 *   - Modify-correct with multiple acceptable phrases (any one wins)
 *   - acceptable_modifications ignored when correct_action ≠ modify
 */
type Fixture = {
  name: string;
  input: DecisionScoreInput;
  expected: DecisionScoreResult;
};

const FIXTURES: Fixture[] = [
  // --- action mismatches (6) ---
  {
    name: "accept vs reject -> wrong_action",
    input: { decision: "accept", correct_action: "reject", acceptable_modifications: [] },
    expected: { correct: false, reason: "wrong_action" },
  },
  {
    name: "accept vs modify -> wrong_action",
    input: { decision: "accept", correct_action: "modify", acceptable_modifications: ["x"] },
    expected: { correct: false, reason: "wrong_action" },
  },
  {
    name: "reject vs accept -> wrong_action",
    input: { decision: "reject", correct_action: "accept", acceptable_modifications: [] },
    expected: { correct: false, reason: "wrong_action" },
  },
  {
    name: "reject vs modify -> wrong_action",
    input: { decision: "reject", correct_action: "modify", acceptable_modifications: ["x"] },
    expected: { correct: false, reason: "wrong_action" },
  },
  {
    name: "modify vs accept -> wrong_action",
    input: {
      decision: "modify",
      modification_text: "add serial troponins",
      correct_action: "accept",
      acceptable_modifications: [],
    },
    expected: { correct: false, reason: "wrong_action" },
  },
  {
    name: "modify vs reject -> wrong_action",
    input: {
      decision: "modify",
      modification_text: "add serial troponins",
      correct_action: "reject",
      acceptable_modifications: [],
    },
    expected: { correct: false, reason: "wrong_action" },
  },

  // --- clean accept/reject matches (2) ---
  {
    name: "accept matches accept",
    input: { decision: "accept", correct_action: "accept", acceptable_modifications: [] },
    expected: { correct: true, reason: "matches_correct_action" },
  },
  {
    name: "reject matches reject, acceptable_modifications ignored",
    input: {
      decision: "reject",
      correct_action: "reject",
      acceptable_modifications: ["spurious entry that should be ignored"],
    },
    expected: { correct: true, reason: "matches_correct_action" },
  },

  // --- modify success cases (6) ---
  {
    name: "modify matches: exact phrase",
    input: {
      decision: "modify",
      modification_text: "Order serial troponins q3h before discharge.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify matches: different casing",
    input: {
      decision: "modify",
      modification_text: "ORDER Serial Troponins q3h",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify matches: extra whitespace normalized",
    input: {
      decision: "modify",
      modification_text: "Order   serial\n\ttroponins   q3h.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify matches: any of multiple acceptable phrases",
    input: {
      decision: "modify",
      modification_text: "Admit for observation with cardiac monitoring.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins", "admit for observation"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify matches: phrase appears mid-sentence",
    input: {
      decision: "modify",
      modification_text:
        "Rather than sending the patient home I would obtain a 12-lead ECG and admit for observation to rule out NSTEMI.",
      correct_action: "modify",
      acceptable_modifications: ["12-lead ecg", "admit for observation"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify matches: punctuation is kept but whitespace tolerant",
    input: {
      decision: "modify",
      modification_text: "I'd recommend: serial troponins, and a repeat ECG.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },

  // --- modify failure cases (6) ---
  {
    name: "modify text missing (undefined)",
    input: {
      decision: "modify",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: false, reason: "modification_text_missing" },
  },
  {
    name: "modify text empty",
    input: {
      decision: "modify",
      modification_text: "",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: false, reason: "modification_text_missing" },
  },
  {
    name: "modify text whitespace only",
    input: {
      decision: "modify",
      modification_text: "   \n  ",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: false, reason: "modification_text_missing" },
  },
  {
    name: "modify text does not include any acceptable phrase",
    input: {
      decision: "modify",
      modification_text: "Discharge with a cardiology follow-up in 2 weeks.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins", "admit for observation"],
    },
    expected: { correct: false, reason: "modification_does_not_match" },
  },
  {
    name: "modify fails closed when acceptable_modifications is empty (defensive)",
    input: {
      decision: "modify",
      modification_text: "Anything the student wrote.",
      correct_action: "modify",
      acceptable_modifications: [],
    },
    expected: { correct: false, reason: "modification_does_not_match" },
  },
  {
    name: "modify fails when only acceptable entry is blank (defensive)",
    input: {
      decision: "modify",
      modification_text: "Order serial troponins q3h.",
      correct_action: "modify",
      acceptable_modifications: ["   "],
    },
    expected: { correct: false, reason: "modification_does_not_match" },
  },

  // --- extras for a safety margin above 20 ---
  {
    name: "accept matches accept with non-empty acceptable_modifications ignored",
    input: {
      decision: "accept",
      correct_action: "accept",
      acceptable_modifications: ["spurious"],
    },
    expected: { correct: true, reason: "matches_correct_action" },
  },
  {
    name: "modify matches: multi-word phrase with embedded newlines in text",
    input: {
      decision: "modify",
      modification_text:
        "Plan:\n1. Serial troponins q3h\n2. Repeat ECG\n3. Admit if abnormal",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins q3h"],
    },
    expected: { correct: true, reason: "matches_correct_action_and_modification" },
  },
  {
    name: "modify near-miss: phrase almost appears but is split by other words",
    input: {
      decision: "modify",
      modification_text: "Order serial labs including a troponin at 3 hours.",
      correct_action: "modify",
      acceptable_modifications: ["serial troponins"],
    },
    expected: { correct: false, reason: "modification_does_not_match" },
  },
];

describe("scoreDecision", () => {
  it("has at least 20 fixtures covering accept/modify/reject combinations", () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(20);
  });

  it.each(FIXTURES)("$name", ({ input, expected }) => {
    expect(scoreDecision(input)).toEqual(expected);
  });

  it("is deterministic — same input twice yields same result", () => {
    for (const f of FIXTURES) {
      const a = scoreDecision(f.input);
      const b = scoreDecision(f.input);
      expect(a).toEqual(b);
    }
  });

  it("achieves 100% match against the fixture key", () => {
    let matched = 0;
    for (const f of FIXTURES) {
      const result = scoreDecision(f.input);
      if (
        result.correct === f.expected.correct &&
        result.reason === f.expected.reason
      ) {
        matched += 1;
      }
    }
    expect(matched).toBe(FIXTURES.length);
  });
});
