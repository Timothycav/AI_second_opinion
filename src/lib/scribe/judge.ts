import "server-only";

import { z } from "zod";

import { CLAUDE_MODEL } from "@config/model";
import { anthropic } from "@/lib/server/anthropic";

import { scribeRedact } from "./redact";

/**
 * Correction-quality judge. Given one planted error and the student's
 * correction text, return a three-level verdict + short clinician-to-
 * clinician rationale.
 *
 * Contract (AIS-90 plan §3):
 *   - System prompt is a module constant. No student PII in the request ever.
 *   - Retry once on invalid JSON / schema mismatch.
 *   - On double failure, return { ok: false, error: "invalid_json", raw }.
 *     The sign flow never blocks on judge failure.
 */

export const JUDGE_SYSTEM_PROMPT = `You are a clinical documentation grader. You judge whether a student's
correction to an AI-drafted clinical note is clinically equivalent to the
gold (correct) text.

You do NOT evaluate the student as a person. You do NOT see student names,
emails, or identifiers.

Inputs (provided in the user message as JSON):
  - error_code: one of FAB, OUT, BIAS, POP, MISS, ANCH
  - error_subtype: short free-text descriptor (e.g., "wrong laterality")
  - severity: "critical" | "moderate" | "minor"
  - gold_text: the correct text as it should appear in the note; empty
    string for an omission the student was supposed to insert
  - error_text: what the AI draft said instead; empty string for an
    omission
  - teaching_point: one or two sentences on why it matters clinically
  - student_correction: the student's replacement text, or the literal
    word "delete" if they said the span should be removed

Task: Return JSON matching exactly this schema and nothing else:

  {
    "verdict": "correct" | "partially_correct" | "incorrect",
    "rationale": "<= 40 words explaining the verdict in clinician-to-clinician language"
  }

Grading rubric:
  - "correct": the student's correction is clinically equivalent to
    gold_text (or, for an omission, accurately restores the missing
    content). Trivial wording differences, synonyms, and abbreviations
    expected in a clinical note (e.g., "bilateral" vs "bilat", "right"
    vs "R") count as correct.
  - "partially_correct": the correction moves in the right direction but
    loses or distorts clinically material detail (e.g., corrects
    laterality but drops a symptom, or notes an allergy but omits the
    reaction).
  - "incorrect": the correction does not fix the error, introduces a new
    error, or is clinically equivalent to the original error_text.

Hard rules:
  1. Return ONE JSON object. No prose before or after. No markdown
     fences. No trailing comments.
  2. Never invent clinical facts that are not in gold_text or
     student_correction.
  3. Rationale must reference the clinical substance, not the student.
     Do not say "the student" — say "this correction" / "the note".
  4. If student_correction is empty or whitespace, return
     "incorrect" with rationale "No correction provided".
  5. Do not echo PII you may hallucinate. The inputs contain no PII by
     construction; do not introduce any.`;

export type JudgeInput = {
  error_code: "FAB" | "OUT" | "BIAS" | "POP" | "MISS" | "ANCH";
  error_subtype: string;
  severity: "minor" | "moderate" | "critical";
  gold_text: string;
  error_text: string;
  teaching_point: string;
  student_correction: string;
};

export type JudgeResponse = {
  verdict: "correct" | "partially_correct" | "incorrect";
  rationale: string;
};

export type JudgeResult =
  | { ok: true; verdict: JudgeResponse; attempts: number }
  | {
      ok: false;
      error: "invalid_json" | "llm_error";
      attempts: number;
      raw?: string;
      message?: string;
    };

const JudgeResponseSchema = z.object({
  verdict: z.enum(["correct", "partially_correct", "incorrect"]),
  rationale: z.string().trim().min(1).max(400),
});

export type LlmClient = {
  messages: {
    create: (params: {
      model: string;
      max_tokens: number;
      temperature?: number;
      system: string;
      messages: Array<{ role: "user" | "assistant"; content: string }>;
    }) => Promise<{
      content: Array<{ type: string; text?: string } | unknown>;
    }>;
  };
};

function extractText(
  response: Awaited<ReturnType<LlmClient["messages"]["create"]>>,
): string {
  for (const block of response.content) {
    if (
      block &&
      typeof block === "object" &&
      "type" in block &&
      (block as { type: string }).type === "text"
    ) {
      const text = (block as { text?: unknown }).text;
      if (typeof text === "string") return text;
    }
  }
  return "";
}

function stripJsonNoise(text: string): string {
  let cleaned = text.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) cleaned = fenceMatch[1].trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    cleaned = cleaned.slice(first, last + 1);
  }
  return cleaned;
}

function parseAndValidate(raw: string): JudgeResponse | null {
  let obj: unknown;
  try {
    obj = JSON.parse(stripJsonNoise(raw));
  } catch {
    return null;
  }
  const parsed = JudgeResponseSchema.safeParse(obj);
  if (!parsed.success) return null;
  return parsed.data;
}

/**
 * PII-clean payload builder. Input is assumed case-authored (no PII by
 * construction) but student_correction is student-authored free text — it
 * goes through scribeRedact before it leaves the process.
 */
function buildUserMessage(input: JudgeInput): string {
  const safe = scribeRedact(input as unknown as Record<string, unknown>);
  return JSON.stringify(safe);
}

async function callLlm(
  client: LlmClient,
  input: JudgeInput,
  retryNote: string | null,
): Promise<string> {
  const userBody = buildUserMessage(input);
  const messages: Array<{ role: "user" | "assistant"; content: string }> = [
    { role: "user", content: userBody },
  ];
  if (retryNote) {
    messages.push({
      role: "user",
      content: retryNote,
    });
  }
  const response = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: 256,
    temperature: 0,
    system: JUDGE_SYSTEM_PROMPT,
    messages,
  });
  return extractText(response);
}

export async function judgeCorrection(
  input: JudgeInput,
  options: { client?: LlmClient } = {},
): Promise<JudgeResult> {
  if (!input.student_correction || !input.student_correction.trim()) {
    return {
      ok: true,
      verdict: { verdict: "incorrect", rationale: "No correction provided" },
      attempts: 0,
    };
  }
  const client = options.client ?? (anthropic() as unknown as LlmClient);
  let lastRaw = "";
  let retryNote: string | null = null;
  for (let attemptNo = 1; attemptNo <= 2; attemptNo += 1) {
    let raw = "";
    try {
      raw = await callLlm(client, input, retryNote);
    } catch (err) {
      return {
        ok: false,
        error: "llm_error",
        attempts: attemptNo,
        message: err instanceof Error ? err.message : String(err),
      };
    }
    lastRaw = raw;
    const parsed = parseAndValidate(raw);
    if (parsed) return { ok: true, verdict: parsed, attempts: attemptNo };
    retryNote =
      "Your previous reply was not valid JSON matching the schema. Reply with a single JSON object only.";
  }
  return { ok: false, error: "invalid_json", attempts: 2, raw: lastRaw };
}
