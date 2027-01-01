import { describe, expect, it, vi } from "vitest";

import {
  JUDGE_SYSTEM_PROMPT,
  judgeCorrection,
  type JudgeInput,
  type LlmClient,
} from "./judge";

const INPUT: JudgeInput = {
  error_code: "FAB",
  error_subtype: "wrong laterality",
  severity: "critical",
  gold_text: "right-sided chest pain",
  error_text: "left-sided chest pain",
  teaching_point: "Laterality drives the differential.",
  student_correction: "right-sided chest pain",
};

function fakeClient(replies: Array<string | Error>): LlmClient {
  let i = 0;
  return {
    messages: {
      create: vi.fn().mockImplementation(async () => {
        const reply = replies[i++];
        if (reply instanceof Error) throw reply;
        return { content: [{ type: "text", text: reply }] };
      }),
    },
  };
}

describe("judge system prompt invariants", () => {
  it("never says 'student' (per plan §3 rule 3)", () => {
    // Rule: rationale must not say "the student". Not a prompt-content rule,
    // but the prompt itself should warn against it — verify the warning.
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/Do not say "the student"/i);
  });

  it("contains the hard rule about single JSON object", () => {
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/Return ONE JSON object/);
  });

  it("contains the no-PII rule", () => {
    expect(JUDGE_SYSTEM_PROMPT).toMatch(/do not introduce any/i);
  });
});

describe("judgeCorrection — happy path", () => {
  it("returns verdict on first try when response is valid JSON", async () => {
    const client = fakeClient([
      JSON.stringify({ verdict: "correct", rationale: "Matches gold laterality." }),
    ]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.verdict.verdict).toBe("correct");
      expect(r.attempts).toBe(1);
    }
  });

  it("strips code fences before parsing", async () => {
    const client = fakeClient([
      "```json\n" +
        JSON.stringify({ verdict: "partially_correct", rationale: "Drops the SOB detail." }) +
        "\n```",
    ]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(true);
  });
});

describe("judgeCorrection — retry path", () => {
  it("invalid JSON then valid JSON → ok on second attempt", async () => {
    const client = fakeClient([
      "not json at all",
      JSON.stringify({ verdict: "correct", rationale: "Equivalent." }),
    ]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.attempts).toBe(2);
  });

  it("two invalid JSON responses → ok:false invalid_json with raw", async () => {
    const client = fakeClient(["still not json", "also not json"]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe("invalid_json");
      expect(r.attempts).toBe(2);
      expect(r.raw).toBeTruthy();
    }
  });

  it("wrong verdict string fails schema → retry then fail", async () => {
    const client = fakeClient([
      JSON.stringify({ verdict: "maybe", rationale: "x" }),
      JSON.stringify({ verdict: "whatever", rationale: "y" }),
    ]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(false);
  });
});

describe("judgeCorrection — SDK error", () => {
  it("SDK throws → ok:false llm_error, no retry", async () => {
    const client = fakeClient([new Error("429 rate limited")]);
    const r = await judgeCorrection(INPUT, { client });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe("llm_error");
      expect(r.attempts).toBe(1);
    }
  });
});

describe("judgeCorrection — no-correction shortcut", () => {
  it("empty student_correction returns incorrect without calling LLM", async () => {
    const client = fakeClient([]);
    const r = await judgeCorrection({ ...INPUT, student_correction: "   " }, { client });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.verdict.verdict).toBe("incorrect");
    expect(client.messages.create).not.toHaveBeenCalled();
  });
});

describe("judgeCorrection — PII scrub before send", () => {
  it("student_correction containing an email is redacted in the LLM payload", async () => {
    const seen: string[] = [];
    const client: LlmClient = {
      messages: {
        create: vi.fn().mockImplementation(async (params: {
          messages: Array<{ role: string; content: string }>;
        }) => {
          for (const m of params.messages) seen.push(m.content);
          return {
            content: [{ type: "text", text: JSON.stringify({ verdict: "correct", rationale: "ok" }) }],
          };
        }),
      },
    };
    await judgeCorrection(
      { ...INPUT, student_correction: "right-sided, contact me@med.edu" },
      { client },
    );
    expect(seen.some((s) => s.includes("me@med.edu"))).toBe(false);
    expect(seen.some((s) => s.includes("[redacted-email]"))).toBe(true);
  });
});
