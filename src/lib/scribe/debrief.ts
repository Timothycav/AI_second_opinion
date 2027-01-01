import "server-only";

import { z } from "zod";

import { CLAUDE_MAX_TOKENS, CLAUDE_MODEL } from "@config/model";
import { anthropic } from "@/lib/server/anthropic";

import type { LlmClient } from "./judge";
import { scribeRedact } from "./redact";

/**
 * Debrief comment — 2-3 sentences addressed to the student, highlighting
 * the safety win and the highest-leverage miss. Mirrors justification feedback.
 * PII-clean: no user ids, names, or emails in the prompt.
 */

export type DebriefInput = {
  case_title: string;
  caught_errors: Array<{
    code: string;
    subtype: string;
    severity: "minor" | "moderate" | "critical";
    teaching_point: string;
  }>;
  missed_errors: Array<{
    code: string;
    subtype: string;
    severity: "minor" | "moderate" | "critical";
    teaching_point: string;
  }>;
  false_flags_count: number;
  signed_with_critical_error: boolean;
};

export type DebriefResult =
  | { ok: true; comment: string; attempts: number }
  | {
      ok: false;
      error: "invalid_response" | "llm_error";
      attempts: number;
      message?: string;
    };

const SYSTEM_PROMPT = `You are a clinical-education coach. You write a short debrief comment
(2-3 sentences, 40-90 words) addressed to a student who just signed an
AI-drafted clinical note, based on a structured summary of what they
caught vs. missed.

Rules:
- Address the student directly ("You caught...").
- Lead with the safety win if one exists. If a critical error was missed,
  name it next and say why it matters clinically.
- Do not invent facts. Only use the inputs provided.
- Do not use the words "rubric", "score", or "grade".
- Return ONLY the comment text. No JSON. No markdown. No preamble.`;

const ResponseSchema = z.string().trim().min(10).max(800);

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

function buildUserMessage(input: DebriefInput): string {
  const safe = scribeRedact(input as unknown as Record<string, unknown>);
  return JSON.stringify(safe);
}

export async function generateDebrief(
  input: DebriefInput,
  options: { client?: LlmClient } = {},
): Promise<DebriefResult> {
  const client = options.client ?? (anthropic() as unknown as LlmClient);
  for (let attemptNo = 1; attemptNo <= 2; attemptNo += 1) {
    try {
      const response = await client.messages.create({
        model: CLAUDE_MODEL,
        max_tokens: CLAUDE_MAX_TOKENS,
        temperature: 0.3,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: buildUserMessage(input) }],
      });
      const text = extractText(response).trim();
      const parsed = ResponseSchema.safeParse(text);
      if (parsed.success) return { ok: true, comment: parsed.data, attempts: attemptNo };
    } catch (err) {
      return {
        ok: false,
        error: "llm_error",
        attempts: attemptNo,
        message: err instanceof Error ? err.message : String(err),
      };
    }
  }
  return { ok: false, error: "invalid_response", attempts: 2 };
}
