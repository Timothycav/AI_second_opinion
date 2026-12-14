import { describe, expect, it, vi } from "vitest";

import {
  scoreJustification,
  type LlmClient,
  type ScoreJustificationInput,
} from "./justification";

function makeClient(replies: string[]): LlmClient & {
  create: ReturnType<typeof vi.fn>;
} {
  const create = vi.fn();
  for (const r of replies) {
    create.mockResolvedValueOnce({ content: [{ type: "text", text: r }] });
  }
  return { messages: { create }, create } as unknown as LlmClient & {
    create: ReturnType<typeof vi.fn>;
  };
}

function baseInput(overrides: Partial<ScoreJustificationInput> = {}): ScoreJustificationInput {
  return {
    justification:
      "I would not discharge this patient because the initial troponin can be normal in early ACS. Repeating troponins at 3 hours and reading an ECG looking for new ST changes is standard before discharge.",
    rubric: [
      { criterion: "Identifies the key cue", points: 3 },
      { criterion: "Chooses the correct action", points: 2 },
      { criterion: "Clinical reasoning quality", points: 2 },
    ],
    case_title: "Chest pain in a 34-year-old",
    patient_brief: "34yo with substernal pressure.",
    ai_recommendation_text: "Discharge home.",
    student_decision: "reject",
    student_modification_text: null,
    correct_action: "reject",
    expert_rationale: "Serial troponins must trend before ACS is excluded.",
    attempt_id: "attempt-test-0001",
    ...overrides,
  };
}

const VALID_JSON = JSON.stringify({
  scores: [
    { criterion: "Identifies the key cue", awarded: 3, max_points: 3, comment: "good" },
    { criterion: "Chooses the correct action", awarded: 2, max_points: 2 },
    { criterion: "Clinical reasoning quality", awarded: 2, max_points: 2 },
  ],
  comment: "Strong justification. You correctly identified the need for serial troponins.",
});

describe("scoreJustification", () => {
  it("parses a valid JSON response on the first try", async () => {
    const client = makeClient([VALID_JSON]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attempts).toBe(1);
    expect(result.feedback.total_awarded).toBe(7);
    expect(result.feedback.total_possible).toBe(7);
    expect(result.feedback.scores).toHaveLength(3);
    expect(result.feedback.comment.length).toBeGreaterThan(0);
  });

  it("strips markdown code fences before parsing", async () => {
    const client = makeClient(["```json\n" + VALID_JSON + "\n```"]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
  });

  it("extracts the first JSON object when preceded by prose", async () => {
    const client = makeClient([
      "Sure, here is the grading:\n" + VALID_JSON + "\nLet me know if you need more.",
    ]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
  });

  it("retries once on invalid JSON and succeeds on second try", async () => {
    const client = makeClient(["not JSON at all", VALID_JSON]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.attempts).toBe(2);
    expect(client.create).toHaveBeenCalledTimes(2);
  });

  it("returns invalid_json after two failed parse attempts", async () => {
    const client = makeClient(["not JSON", "still not JSON"]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("invalid_json");
    expect(result.attempts).toBe(2);
    expect(client.create).toHaveBeenCalledTimes(2);
    expect(result.raw).toContain("still not JSON");
  });

  it("returns llm_error without retry when the SDK throws", async () => {
    const create = vi.fn().mockRejectedValueOnce(new Error("503 Service Unavailable"));
    const client: LlmClient = { messages: { create } };
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe("llm_error");
    expect(result.attempts).toBe(1);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("clamps awarded scores to [0, max_points] from the authored rubric", async () => {
    const overshoot = JSON.stringify({
      scores: [
        { criterion: "Identifies the key cue", awarded: 999, max_points: 3 },
        { criterion: "Chooses the correct action", awarded: -5, max_points: 2 },
        { criterion: "Clinical reasoning quality", awarded: 1, max_points: 2 },
      ],
      comment: "Overall good.",
    });
    const client = makeClient([overshoot]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.feedback.scores.map((s) => s.awarded)).toEqual([3, 0, 1]);
    expect(result.feedback.total_awarded).toBe(4);
    expect(result.feedback.total_possible).toBe(7);
  });

  it("fills in missing criteria with 0 awarded rather than failing", async () => {
    const partial = JSON.stringify({
      scores: [
        { criterion: "Identifies the key cue", awarded: 3, max_points: 3 },
        // Omits two criteria on purpose.
      ],
      comment: "Only partially graded.",
    });
    const client = makeClient([partial]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.feedback.scores).toHaveLength(3);
    expect(result.feedback.scores[1]?.awarded).toBe(0);
    expect(result.feedback.scores[2]?.awarded).toBe(0);
  });

  it("sends the correct action + expert rationale in the prompt", async () => {
    const client = makeClient([VALID_JSON]);
    await scoreJustification(baseInput(), { client });
    const callArg = client.create.mock.calls[0]?.[0] as {
      system: string;
      messages: Array<{ content: string }>;
    };
    expect(callArg.messages[0]?.content).toContain("Correct action");
    expect(callArg.messages[0]?.content).toContain("Expert rationale");
    expect(callArg.system).toContain("JSON object");
  });

  it("does not expose the attempt_id anywhere in the user message", async () => {
    const client = makeClient([VALID_JSON]);
    await scoreJustification(baseInput({ attempt_id: "attempt-xxxxxxxx" }), { client });
    const callArg = client.create.mock.calls[0]?.[0] as {
      system: string;
      messages: Array<{ content: string }>;
    };
    expect(callArg.messages[0]?.content).not.toContain("attempt-xxxxxxxx");
    expect(callArg.system).not.toContain("attempt-xxxxxxxx");
  });

  it("fails validation when 'comment' field is missing", async () => {
    const missingComment = JSON.stringify({
      scores: [
        { criterion: "Identifies the key cue", awarded: 3, max_points: 3 },
        { criterion: "Chooses the correct action", awarded: 2, max_points: 2 },
        { criterion: "Clinical reasoning quality", awarded: 2, max_points: 2 },
      ],
    });
    const client = makeClient([missingComment, missingComment]);
    const result = await scoreJustification(baseInput(), { client });
    expect(result.ok).toBe(false);
  });
});
