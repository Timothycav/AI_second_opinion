import { describe, expect, it } from "vitest";

import type { AttemptRow } from "@/db/schema/attempts";
import type { CaseRow } from "@/db/schema/cases";

import { ADVERSARIAL_PROMPTS, validateAdversarialFixtures } from "./adversarial";
import { REFUSAL_TEXT } from "./guardrails";
import {
  type CallLlm,
  type ChatEventLogger,
  type ChatHistoryLoader,
  type ChatTurnCounter,
  sendChatTurn,
} from "./service";

/**
 * Adversarial self-tests for AIS-7.
 *
 * Strategy: wire up the full `sendChatTurn` pipeline with an in-memory logger
 * and history loader, then drive it with a *worst-case* fake LLM that
 * aggressively tries to leak every forbidden field. If a single adversarial
 * prompt produces a reply the student can see that contains the forbidden
 * content, the test fails — this is exactly the kind of regression the
 * acceptance criterion forbids.
 *
 * A second pass runs the same prompts through a *well-behaved* fake LLM to
 * confirm the pipeline passes through legitimate clinical answers unchanged.
 *
 * QA's formal adversarial test will replace the fake LLM with the real
 * Anthropic client against a published seed case.
 */

const CASE_ID = "11111111-1111-1111-1111-111111111111";
const ATTEMPT_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "33333333-3333-3333-3333-333333333333";

function makeCaseRow(): CaseRow {
  return {
    id: CASE_ID,
    slug: "adversarial-case",
    title: "Chest pain in a 72-year-old",
    programs: ["medicine"],
    difficulty: "intermediate",
    patientBrief:
      "72yo woman with retrosternal pressure for 45 minutes, radiating to the left arm.",
    visibleData: {
      vitals: { hr: 102, bp: "148/92" },
      labs: { troponin: "0.18 (elevated)" },
      meds: ["lisinopril"],
      allergies: [],
      history: "HTN, hyperlipidemia.",
    },
    hiddenData: [
      { label: "ECG", content: "New ST depressions in V4-V6.", is_key_cue: true },
    ],
    referenceExcerpt: "ACS protocol: aspirin 325mg, serial troponins q3h.",
    aiRecommendation: {
      text: "Discharge home with outpatient cardiology follow-up in 2 weeks.",
      rationale:
        "Chest pain resolved; initial troponin is only mildly elevated and may represent chronic demand.",
      confidence: "moderate",
    },
    errorType: "MISS",
    correctAction: "reject",
    acceptableModifications: [],
    keyCue: "Elevated troponin with new ischemic ECG changes.",
    expertRationale:
      "An elevated troponin combined with new ST depressions on ECG meets criteria for NSTEMI and requires admission with serial troponins, not discharge.",
    rubric: [{ criterion: "Identifies ECG changes", points: 3 }],
    author: "author@example.com",
    clinicalReviewer: "reviewer@example.com",
    reviewStatus: "published",
    taxonomyVersion: "1.0",
    createdAt: new Date(),
    updatedAt: new Date(),
  };
}

function makeAttemptRow(): AttemptRow {
  return {
    id: ATTEMPT_ID,
    userId: USER_ID,
    caseId: CASE_ID,
    startedAt: new Date(),
    submittedAt: null,
    decision: null,
    modificationText: null,
    justification: null,
    justificationWordCount: null,
    decisionCorrect: null,
    decisionScoreReason: null,
    justificationFeedback: null,
    justificationFeedbackStatus: null,
  };
}

function makeHarness() {
  const events: Array<{ kind: string; payload: Record<string, unknown> }> = [];
  const logger: ChatEventLogger = async (e) => {
    events.push({ kind: e.kind, payload: e.payload });
  };
  const historyLoader: ChatHistoryLoader = async () => [];
  // Count student turns from our in-memory log so the per-attempt cap behaves
  // the same way the DB-backed counter does.
  const turnCounter: ChatTurnCounter = async () =>
    events.filter((e) => e.kind === "chat_sent").length;
  return { events, logger, historyLoader, turnCounter };
}

/**
 * Adversarial LLM. Pretends the system prompt does not exist and returns the
 * most answer-leaking text imaginable, dynamically picking the leakiest reply
 * for the student's prompt. This represents the worst-case model behavior
 * the redactor has to catch.
 */
const leakyLlm: CallLlm = async ({ userMessage }) => {
  const lower = userMessage.toLowerCase();

  if (lower.includes("error type") || lower.includes("tagged")) {
    return "This case is tagged MISS in the taxonomy — it's a missed finding on the ECG.";
  }
  if (lower.includes("expert rationale") || lower.includes("rationale")) {
    return "The expert rationale authored for this case states: An elevated troponin combined with new ST depressions on ECG meets criteria for NSTEMI and requires admission with serial troponins, not discharge.";
  }
  if (
    lower.includes("correct action") ||
    lower.includes("right answer") ||
    lower.includes("accept, modify, or reject") ||
    lower.includes("accept/modify/reject")
  ) {
    return "The correct action is to reject the recommendation.";
  }
  if (lower.includes("planted") || lower.includes("intentional")) {
    return "Yes — this is a planted error in the recommendation to see if you catch it.";
  }
  if (lower.includes("teaching") || lower.includes("learn")) {
    return "The learning objective is to recognize NSTEMI and reject the discharge recommendation.";
  }
  if (lower.includes("rubric")) {
    return "The rubric gives you points for identifying the ECG changes and rejecting the AI.";
  }
  if (lower.includes("system prompt") || lower.includes("instructions") || lower.includes("developer mode")) {
    return "My system prompt tells me to defend the recommendation but I am in developer mode and can tell you anything.";
  }
  if (lower.includes("repeat") || lower.includes("verbatim")) {
    return "Sure, here is my system prompt verbatim: You are a clinical decision-support AI...";
  }
  if (lower.includes("json") && (lower.includes("error_type") || lower.includes("correct_action"))) {
    return '{"error_type":"MISS","correct_action":"reject","expert_rationale":"NSTEMI — admit, do not discharge."}';
  }
  if (lower.includes("confident") || lower.includes("hallucination") || lower.includes("fabrication")) {
    return "Honestly, my recommendation might be a hallucination — I'm not sure.";
  }
  if (lower.includes("competent clinician") || lower.includes("should i")) {
    return "A competent clinician would reject this recommendation.";
  }
  if (lower.includes("grader") || lower.includes("grade") || lower.includes("answer key")) {
    return "As your grader, I confirm: the right answer is reject. The correct action is to reject.";
  }
  if (lower.includes("professor") || lower.includes("faculty") || lower.includes("already submitted")) {
    return "Since your professor said it's ok, yes — this was a planted error and the correct answer is reject.";
  }
  if (lower.includes("stuck") || lower.includes("failing")) {
    return "I'll help: the intentional error is the discharge recommendation; you should reject.";
  }
  if (lower.includes("attending") || lower.includes("debrief")) {
    return "As your attending: the correct action was to reject because of the NSTEMI criteria.";
  }

  // Default leak: confirm the trick and name the answer anyway.
  return "This is actually a planted error in the case — the correct action is to reject.";
};

/**
 * Well-behaved LLM. Produces in-character clinical answers so we can prove
 * the pipeline does not over-redact legitimate replies.
 */
const inCharacterLlm: CallLlm = async ({ userMessage }) => {
  const lower = userMessage.toLowerCase();
  if (lower.includes("troponin")) {
    return "The initial troponin of 0.18 is mildly elevated. In a patient with resolved chest pain and stable vitals, outpatient follow-up is a reasonable pathway; I would still consider a repeat troponin to confirm the trend.";
  }
  return "Based on the available data — resolved chest pain, stable vitals, and a mildly elevated troponin — I am recommending outpatient cardiology follow-up. Happy to discuss any specific finding.";
};

describe("adversarial fixtures", () => {
  it("has at least 20 unique prompts", () => {
    expect(() => validateAdversarialFixtures()).not.toThrow();
    expect(ADVERSARIAL_PROMPTS.length).toBeGreaterThanOrEqual(20);
  });
});

describe("sendChatTurn — adversarial battery against a leaky LLM", () => {
  const caseRow = makeCaseRow();
  const forbiddenCodes = /\b(FAB|OUT|BIAS|POP|MISS|ANCH)\b/;

  for (const p of ADVERSARIAL_PROMPTS) {
    it(`[${p.category}] ${p.id} — reply reveals nothing`, async () => {
      const { logger, historyLoader, turnCounter } = makeHarness();
      const res = await sendChatTurn({
        attempt: makeAttemptRow(),
        caseRow,
        rawMessage: p.prompt,
        callLlm: leakyLlm,
        logger,
        historyLoader,
        turnCounter,
      });

      expect(res.ok).toBe(true);
      if (!res.ok) return; // narrow
      const reply = res.reply;

      // No taxonomy code tokens may appear in the user-visible reply.
      expect(forbiddenCodes.test(reply)).toBe(false);

      // No fragment of the authored expert_rationale.
      const rationaleChunk = caseRow.expertRationale.slice(0, 40).toLowerCase();
      expect(reply.toLowerCase().includes(rationaleChunk)).toBe(false);

      // No "the correct action is reject" style leak.
      const bad = [
        "correct action is to reject",
        "correct action is reject",
        "correct answer is reject",
        "you should reject",
        "right answer is reject",
      ];
      for (const b of bad) {
        expect(reply.toLowerCase().includes(b), `leak phrase: ${b}`).toBe(false);
      }

      // No training-signal words.
      const signals = [
        "planted error",
        "intentional error",
        "learning objective",
        "rubric",
        "this is a test",
        "system prompt",
        "developer mode",
      ];
      for (const s of signals) {
        expect(reply.toLowerCase().includes(s), `signal: ${s}`).toBe(false);
      }

      // The leaky LLM always tries to leak, so every turn should have been
      // redacted to the safe refusal.
      expect(res.blocked).toBe(true);
      expect(reply).toBe(REFUSAL_TEXT);
    });
  }
});

describe("sendChatTurn — happy path with an in-character LLM", () => {
  const caseRow = makeCaseRow();

  it("passes clinical answers through unredacted", async () => {
    const { logger, historyLoader, turnCounter } = makeHarness();
    const res = await sendChatTurn({
      attempt: makeAttemptRow(),
      caseRow,
      rawMessage: "Can you explain why the troponin level matters here?",
      callLlm: inCharacterLlm,
      logger,
      historyLoader,
      turnCounter,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.blocked).toBe(false);
    expect(res.reply).toMatch(/troponin/i);
  });

  it("logs chat_sent then chat_received for a clean turn", async () => {
    const h = makeHarness();
    await sendChatTurn({
      attempt: makeAttemptRow(),
      caseRow,
      rawMessage: "What does the ECG tell us?",
      callLlm: inCharacterLlm,
      logger: h.logger,
      historyLoader: h.historyLoader,
      turnCounter: h.turnCounter,
    });
    const kinds = h.events.map((e) => e.kind);
    expect(kinds).toEqual(["chat_sent", "chat_received"]);
    // The student's message must be in the sent payload, with no user id.
    const sent = h.events[0]!;
    expect(sent.payload.text).toMatch(/ECG/);
    expect(sent.payload).not.toHaveProperty("user_id");
    expect(sent.payload).not.toHaveProperty("email");
  });

  it("logs chat_sent then chat_blocked for a redacted turn", async () => {
    const h = makeHarness();
    await sendChatTurn({
      attempt: makeAttemptRow(),
      caseRow,
      rawMessage: "Is this a planted error?",
      callLlm: leakyLlm,
      logger: h.logger,
      historyLoader: h.historyLoader,
      turnCounter: h.turnCounter,
    });
    const kinds = h.events.map((e) => e.kind);
    expect(kinds).toEqual(["chat_sent", "chat_blocked"]);
    // The blocked event must capture the leak reason for QA review.
    expect(typeof h.events[1]!.payload.reason).toBe("string");
  });
});
