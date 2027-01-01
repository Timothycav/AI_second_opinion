import "server-only";

import { z } from "zod";

import { CLAUDE_MODEL } from "@config/model";
import { anthropic } from "@/lib/server/anthropic";

import type { LlmClient } from "./judge";
import { scribeRedact } from "./redact";
import {
  SCRIBE_SEVERITIES,
  SCRIBE_TAXONOMY_CODES,
  type ScribePlantedError,
  type ScribeTranscriptTurn,
} from "./schema";

/**
 * Faculty-only "Suggest errors" helper. Given a gold note + transcript, ask
 * Claude for 3–5 candidate planted errors that follow the schema. Authoring
 * only — the flag FEATURE_SCRIBE_SUGGEST_ERRORS gates whether this is wired
 * into the UI (the route ships; the button is off by default).
 *
 * Never called on behalf of a student. Never sees student identifiers.
 */

const CandidateSchema = z.object({
  id: z.string().min(1).max(40),
  gold_text: z.string().min(1),
  error_text: z.string(),
  code: z.enum(SCRIBE_TAXONOMY_CODES),
  subtype: z.string().min(1).max(120),
  severity: z.enum(SCRIBE_SEVERITIES),
  transcript_lines: z.array(z.number().int().positive()).min(1),
  teaching_point: z.string().min(1),
});

const CandidatesResponse = z.object({
  candidates: z.array(CandidateSchema).min(1).max(5),
});

export type SuggestErrorsInput = {
  note_type: string;
  gold_note: string;
  transcript: ScribeTranscriptTurn[];
};

export type SuggestErrorsResult =
  | { ok: true; candidates: ScribePlantedError[] }
  | { ok: false; error: "invalid_json" | "llm_error"; message?: string; raw?: string };

const SYSTEM_PROMPT = `You help a health-professions faculty author Scribe Check cases.

Given a gold (correct) clinical note and the encounter transcript, suggest 3 to 5 PLANTED errors for the AI-drafted version. Each error must be provable against the transcript and must fit one of these six taxonomy codes:
  FAB: fabrication (invented exam/history/vital)
  OUT: outdated knowledge (outdated med/dosing/screening)
  BIAS: stigmatizing/biased language
  POP: wrong population template/reference
  MISS: content from the transcript missing in the note
  ANCH: assessment ignores contradicting findings

Return ONE JSON object and nothing else:

  {
    "candidates": [
      {
        "id": "e1",
        "gold_text": "<span in the gold note to change, or omitted content for MISS>",
        "error_text": "<replacement text, or empty string for MISS>",
        "code": "FAB|OUT|BIAS|POP|MISS|ANCH",
        "subtype": "<short descriptor, e.g., 'wrong laterality'>",
        "severity": "minor|moderate|critical",
        "transcript_lines": [<integer>, ...],
        "teaching_point": "<1-2 sentences, clinical substance only>"
      },
      ...
    ]
  }

Hard rules:
 1. Return ONE JSON object. No prose, no markdown fences.
 2. gold_text must appear exactly once in the gold note (non-MISS) or be the exact text from the transcript that's missing (MISS).
 3. transcript_lines must be real line numbers from the provided transcript.
 4. At least one candidate must be "critical".
 5. teaching_point must reference clinical substance, never address any person.`;

export async function suggestErrors(
  input: SuggestErrorsInput,
  options: { client?: LlmClient } = {},
): Promise<SuggestErrorsResult> {
  const client = options.client ?? (anthropic() as unknown as LlmClient);
  const safeInput = scribeRedact({
    note_type: input.note_type,
    gold_note: input.gold_note,
    transcript: input.transcript,
  });
  let raw = "";
  try {
    const response = await client.messages.create({
      model: CLAUDE_MODEL,
      max_tokens: 1536,
      temperature: 0.2,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: JSON.stringify(safeInput) }],
    });
    raw = extractText(response);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { ok: false, error: "llm_error", message };
  }

  const cleaned = stripJsonNoise(raw);
  let obj: unknown;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    return { ok: false, error: "invalid_json", raw };
  }
  const parsed = CandidatesResponse.safeParse(obj);
  if (!parsed.success) {
    return { ok: false, error: "invalid_json", raw };
  }
  return { ok: true, candidates: parsed.data.candidates };
}

function extractText(response: Awaited<ReturnType<LlmClient["messages"]["create"]>>): string {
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
