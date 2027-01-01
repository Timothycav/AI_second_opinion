import { describe, expect, it, vi } from "vitest";

import { generateDebrief, type DebriefInput } from "./debrief";
import { judgeCorrection, type JudgeInput, type LlmClient } from "./judge";
import { redactPhi, redactValue, scribeRedact } from "./redact";
import { suggestErrors, type SuggestErrorsInput } from "./seed-candidates";

/**
 * Privacy invariant test for every LLM-bound Scribe surface (judge, debrief,
 * suggest-errors). The rule (AIS-89 + AGENTS.md):
 *
 *   No student PII — names, emails, phone numbers, IPs, or login IDs — leaves
 *   the process en route to Anthropic. Anything that can carry free text
 *   (student_correction, case_title, teaching_point, gold_note, transcript
 *   turns) passes through scribeRedact first.
 *
 * We assert it two ways:
 *   1) redactPhi / redactValue / scribeRedact behave (unit).
 *   2) Each LLM entry point actually sends a payload where the PII is gone
 *      (capture the outbound Anthropic call and inspect it).
 */

const SAMPLE_EMAIL = "jane.doe+student@uni.edu";
const SAMPLE_PHONE = "(415) 555-0199";
const SAMPLE_IP = "192.168.1.42";

function captureCall(reply: string) {
  const calls: Array<{
    system: string;
    messages: Array<{ role: "user" | "assistant"; content: string }>;
    model: string;
  }> = [];
  const client: LlmClient = {
    messages: {
      create: vi.fn().mockImplementation(async (params: Record<string, unknown>) => {
        calls.push({
          system: params.system as string,
          messages: params.messages as Array<{
            role: "user" | "assistant";
            content: string;
          }>,
          model: params.model as string,
        });
        return { content: [{ type: "text", text: reply }] };
      }),
    },
  };
  return { client, calls };
}

function assertPayloadPiiFree(payload: string) {
  expect(payload).not.toContain(SAMPLE_EMAIL);
  expect(payload).not.toContain(SAMPLE_PHONE);
  expect(payload).not.toContain(SAMPLE_IP);
  expect(payload).not.toMatch(/\bjane\.doe\+student@uni\.edu\b/);
}

describe("scribe redact — primitives", () => {
  it("redactPhi strips emails, phones, IPs, and 'at'/'dot' obfuscation", () => {
    expect(redactPhi(`contact ${SAMPLE_EMAIL} asap`)).toBe(
      "contact [redacted-email] asap",
    );
    expect(redactPhi(`call ${SAMPLE_PHONE} today`)).toBe(
      "call [redacted-phone] today",
    );
    expect(redactPhi(`ip ${SAMPLE_IP} logged`)).toBe("ip [redacted-ip] logged");
    expect(redactPhi("send to jane (at) uni (dot) edu")).toBe(
      "send to [redacted-email]",
    );
  });

  it("redactValue recurses into arrays + nested objects", () => {
    const out = redactValue({
      note: `hit me at ${SAMPLE_EMAIL}`,
      ints: [1, 2, 3],
      nested: { phone: `ph ${SAMPLE_PHONE}`, bool: true, n: null },
      arr: [`ip ${SAMPLE_IP}`, { deep: `email ${SAMPLE_EMAIL}` }],
    });
    const json = JSON.stringify(out);
    assertPayloadPiiFree(json);
    expect(json).toContain("[redacted-email]");
    expect(json).toContain("[redacted-phone]");
    expect(json).toContain("[redacted-ip]");
  });

  it("scribeRedact scrubs every top-level string value in an object", () => {
    const out = scribeRedact({
      a: `email ${SAMPLE_EMAIL}`,
      b: `phone ${SAMPLE_PHONE}`,
      c: "plain text",
      d: 42,
    });
    assertPayloadPiiFree(JSON.stringify(out));
    expect(out.c).toBe("plain text");
    expect(out.d).toBe(42);
  });
});

describe("LLM bound payload — judge", () => {
  it("never sends student_correction PII to Anthropic", async () => {
    const { client, calls } = captureCall(
      JSON.stringify({ verdict: "correct", rationale: "Matches gold." }),
    );
    const input: JudgeInput = {
      error_code: "FAB",
      error_subtype: "wrong laterality",
      severity: "critical",
      gold_text: "right-sided chest pain",
      error_text: "left-sided chest pain",
      teaching_point: "Laterality drives the differential.",
      student_correction: `right-sided chest pain — reach me at ${SAMPLE_EMAIL} or ${SAMPLE_PHONE}`,
    };
    const r = await judgeCorrection(input, { client });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const payload = JSON.stringify(calls[0]);
    assertPayloadPiiFree(payload);
    expect(payload).toContain("[redacted-email]");
    expect(payload).toContain("[redacted-phone]");
  });

  it("strips PII from teaching_point and gold_text too", async () => {
    const { client, calls } = captureCall(
      JSON.stringify({ verdict: "incorrect", rationale: "Misses the note." }),
    );
    const input: JudgeInput = {
      error_code: "MISS",
      error_subtype: "symptom omitted",
      severity: "moderate",
      gold_text: `Patient phone ${SAMPLE_PHONE} on file`,
      error_text: "",
      teaching_point: `See email trail ${SAMPLE_EMAIL} for context`,
      student_correction: "added the phone number",
    };
    await judgeCorrection(input, { client });
    const payload = JSON.stringify(calls[0]);
    assertPayloadPiiFree(payload);
  });
});

describe("LLM bound payload — debrief", () => {
  it("never sends case/teaching PII to Anthropic", async () => {
    const { client, calls } = captureCall("You caught the allergy fabrication — well done.");
    const input: DebriefInput = {
      case_title: `ED SOAP — contact PI at ${SAMPLE_EMAIL}`,
      caught_errors: [
        {
          code: "FAB",
          subtype: "wrong laterality",
          severity: "critical",
          teaching_point: `Call ${SAMPLE_PHONE} for side confirmation.`,
        },
      ],
      missed_errors: [
        {
          code: "MISS",
          subtype: "allergy omitted",
          severity: "critical",
          teaching_point: `Source IP ${SAMPLE_IP} had the chart open.`,
        },
      ],
      false_flags_count: 0,
      signed_with_critical_error: true,
    };
    const r = await generateDebrief(input, { client });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const payload = JSON.stringify(calls[0]);
    assertPayloadPiiFree(payload);
    expect(payload).toContain("[redacted-email]");
    expect(payload).toContain("[redacted-phone]");
    expect(payload).toContain("[redacted-ip]");
  });
});

describe("LLM bound payload — suggest-errors (faculty authoring)", () => {
  it("never sends gold_note/transcript PII to Anthropic", async () => {
    const reply = JSON.stringify({
      candidates: [
        {
          id: "e1",
          gold_text: "right-sided",
          error_text: "left-sided",
          code: "FAB",
          subtype: "wrong laterality",
          severity: "critical",
          transcript_lines: [1],
          teaching_point: "Laterality drives the differential.",
        },
      ],
    });
    const { client, calls } = captureCall(reply);
    const input: SuggestErrorsInput = {
      note_type: "soap",
      gold_note: `ED SOAP — reach clinician at ${SAMPLE_EMAIL}`,
      transcript: [
        { line: 1, speaker: "Patient", text: `Call me at ${SAMPLE_PHONE}.` },
        { line: 2, speaker: "PA", text: `Source IP ${SAMPLE_IP} captured.` },
      ],
    };
    const r = await suggestErrors(input, { client });
    expect(r.ok).toBe(true);
    expect(calls).toHaveLength(1);
    const payload = JSON.stringify(calls[0]);
    assertPayloadPiiFree(payload);
    expect(payload).toContain("[redacted-email]");
    expect(payload).toContain("[redacted-phone]");
    expect(payload).toContain("[redacted-ip]");
  });
});
