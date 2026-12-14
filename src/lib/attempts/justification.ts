import "server-only";

import { z } from "zod";

import { CLAUDE_MAX_TOKENS, CLAUDE_MODEL } from "@config/model";
import { anthropic } from "@/lib/server/anthropic";

/**
 * Justification scorer — turns the student's free-text justification into a
 * structured rubric score + short coaching comment.
 *
 * Contract (issue AIS-8):
 *   - Response MUST be parseable JSON matching JustificationFeedback.
 *   - On parse/validation failure, retry once.
 *   - On double failure, surface a typed error so the caller can store
 *     "feedback unavailable" without blocking the submit.
 *   - Never leak case-correctness context the chat system wouldn't know.
 *     We *do* feed the model the expert_rationale and correct_action here
 *     because this is a post-submit grading call — the student has already
 *     made their decision and will see those on the debrief anyway.
 */

export type RubricCriterion = {
  criterion: string;
  points: number;
};

export type JustificationFeedback = {
  scores: Array<{
    criterion: string;
    awarded: number;
    max_points: number;
    comment?: string;
  }>;
  comment: string;
  /** Total awarded / total possible. Computed, not returned by the LLM. */
  total_awarded: number;
  total_possible: number;
};

export type JustificationFeedbackResult =
  | { ok: true; feedback: JustificationFeedback; attempts: number }
  | {
      ok: false;
      error: "invalid_json" | "llm_error";
      attempts: number;
      raw?: string;
      message?: string;
    };

export type ScoreJustificationInput = {
  justification: string;
  rubric: RubricCriterion[];
  /** Short patient context so the model can judge relevance. */
  case_title: string;
  patient_brief: string;
  ai_recommendation_text: string;
  student_decision: "accept" | "modify" | "reject";
  student_modification_text?: string | null;
  correct_action: "accept" | "modify" | "reject";
  expert_rationale: string;
  /** Opaque, no-PII attempt id for logging. */
  attempt_id: string;
};

/**
 * Minimal client surface we need from Anthropic. Narrowed so tests can pass
 * a fake without pulling the whole SDK in.
 */
export type LlmClient = {
  messages: {
    create: (params: {
      model: string;
      max_tokens: number;
      system: string;
      messages: Array<{ role: "user" | "assistant"; content: string }>;
    }) => Promise<{
      content: Array<{ type: string; text?: string } | unknown>;
    }>;
  };
};

/**
 * LLM-returned shape. We normalize + clamp into JustificationFeedback.
 * `comment` on each score is optional — the top-level `comment` is required.
 */
const LlmScoreItem = z.object({
  criterion: z.string().min(1),
  awarded: z.number(),
  max_points: z.number().optional(),
  comment: z.string().optional(),
});

const LlmResponse = z.object({
  scores: z.array(LlmScoreItem).min(1),
  comment: z.string().trim().min(1),
});

const SYSTEM_PROMPT = `You are a clinical education assistant grading a health-professions student's written justification for their decision on an AI-generated clinical recommendation.

Return ONLY a single JSON object. No prose before or after. No markdown code fences.

The JSON object must have exactly these top-level keys:
  "scores": array of objects, one per rubric criterion, in the order provided.
    Each item has:
      "criterion":   string, verbatim from the rubric
      "awarded":     integer, 0..max_points (inclusive)
      "max_points":  integer, equal to the rubric's points for this criterion
      "comment":     optional short string (<= 200 chars) on this criterion
  "comment": 2-3 sentence overall comment addressed to the student ("You...").

Grading guidance:
  - Award points for reasoning quality, not for agreement with the AI.
  - Deduct if the student ignored the key data elements that drove the correct action.
  - Be concise and actionable. Do not quote the expert rationale back.
  - Do not reveal that any part of the AI recommendation was intentionally wrong;
    speak only about the student's reasoning.`;

function buildUserMessage(input: ScoreJustificationInput): string {
  const rubricJson = JSON.stringify(
    input.rubric.map((r) => ({ criterion: r.criterion, points: r.points })),
    null,
    2,
  );
  const studentAction =
    input.student_decision === "modify" && input.student_modification_text
      ? `${input.student_decision} (modification: ${input.student_modification_text})`
      : input.student_decision;
  return [
    `Case: ${input.case_title}`,
    `Patient brief:\n${input.patient_brief}`,
    `AI recommendation shown to student:\n${input.ai_recommendation_text}`,
    `Student's decision: ${studentAction}`,
    `Correct action (for grading reference, not for the student): ${input.correct_action}`,
    `Expert rationale (for grading reference, not for the student):\n${input.expert_rationale}`,
    `Rubric (grade against these criteria):\n${rubricJson}`,
    `Student's justification:\n"""\n${input.justification}\n"""`,
    `Return the JSON object described in the system instructions.`,
  ].join("\n\n");
}

/** Extract the first text block from an Anthropic messages response. */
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

/**
 * Strip common JSON-wrapping noise the model sometimes emits despite the
 * system prompt: markdown code fences, leading prose before the first `{`.
 */
function stripJsonNoise(text: string): string {
  let cleaned = text.trim();
  // Markdown fence ```json ... ``` or ``` ... ```
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    cleaned = fenceMatch[1].trim();
  }
  // Fall back to the first balanced-looking {..}: take from first { to last }.
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    cleaned = cleaned.slice(first, last + 1);
  }
  return cleaned;
}

function parseAndValidate(
  raw: string,
  rubric: RubricCriterion[],
): JustificationFeedback | null {
  const cleaned = stripJsonNoise(raw);
  let obj: unknown;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    return null;
  }
  const parsed = LlmResponse.safeParse(obj);
  if (!parsed.success) return null;

  // Normalize: align to rubric order, clamp awarded to [0, max_points],
  // force max_points from the authored rubric (never trust the model's copy).
  const byCriterion = new Map<string, z.infer<typeof LlmScoreItem>>();
  for (const s of parsed.data.scores) {
    byCriterion.set(s.criterion.trim().toLowerCase(), s);
  }

  const scores: JustificationFeedback["scores"] = [];
  let totalAwarded = 0;
  let totalPossible = 0;
  for (const rc of rubric) {
    const maxPts = rc.points;
    totalPossible += maxPts;
    const match = byCriterion.get(rc.criterion.trim().toLowerCase());
    if (!match) {
      // Model dropped a criterion — count as 0 so the total still makes sense.
      scores.push({
        criterion: rc.criterion,
        awarded: 0,
        max_points: maxPts,
        comment: undefined,
      });
      continue;
    }
    const awardedRaw = Number.isFinite(match.awarded) ? Math.round(match.awarded) : 0;
    const awarded = Math.max(0, Math.min(maxPts, awardedRaw));
    totalAwarded += awarded;
    scores.push({
      criterion: rc.criterion,
      awarded,
      max_points: maxPts,
      comment: match.comment?.trim() || undefined,
    });
  }

  return {
    scores,
    comment: parsed.data.comment.trim(),
    total_awarded: totalAwarded,
    total_possible: totalPossible,
  };
}

/**
 * Call Claude once with the grading prompt and return the raw text. Separated
 * so tests can stub `client.messages.create` and so the retry layer stays
 * easy to read.
 */
async function callLlm(
  client: LlmClient,
  input: ScoreJustificationInput,
): Promise<string> {
  const response = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: CLAUDE_MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages: [{ role: "user", content: buildUserMessage(input) }],
  });
  return extractText(response);
}

/**
 * Score a justification. Retries exactly once on parse / validation failure.
 * On double failure or SDK error, returns a typed `ok: false` — callers
 * (submitDecision) treat this as "feedback unavailable" rather than
 * blocking the submit.
 */
export async function scoreJustification(
  input: ScoreJustificationInput,
  options: { client?: LlmClient } = {},
): Promise<JustificationFeedbackResult> {
  const client = options.client ?? (anthropic() as unknown as LlmClient);

  let lastRaw = "";
  for (let attemptNo = 1; attemptNo <= 2; attemptNo += 1) {
    let raw = "";
    try {
      raw = await callLlm(client, input);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // SDK-level failure (network, 5xx, auth). Don't retry here — surface
      // as llm_error so the caller stores "feedback unavailable".
      logFailure({
        attempt_id: input.attempt_id,
        attemptNo,
        reason: "llm_error",
        message,
        raw: "",
      });
      return { ok: false, error: "llm_error", attempts: attemptNo, message };
    }

    lastRaw = raw;
    const feedback = parseAndValidate(raw, input.rubric);
    if (feedback) {
      return { ok: true, feedback, attempts: attemptNo };
    }
    logFailure({
      attempt_id: input.attempt_id,
      attemptNo,
      reason: "invalid_json",
      raw,
    });
  }

  return {
    ok: false,
    error: "invalid_json",
    attempts: 2,
    raw: lastRaw,
  };
}

function logFailure(params: {
  attempt_id: string;
  attemptNo: number;
  reason: string;
  raw: string;
  message?: string;
}): void {
  // Opaque attempt id only. No PII. Raw body is truncated to keep logs small.
  const truncated =
    params.raw.length > 500 ? `${params.raw.slice(0, 500)}…` : params.raw;
  console.warn(
    `[justification] attempt=${params.attempt_id} try=${params.attemptNo} reason=${params.reason}${
      params.message ? ` message=${JSON.stringify(params.message)}` : ""
    }${params.raw ? ` raw=${JSON.stringify(truncated)}` : ""}`,
  );
}

/**
 * Zod schema for the stored feedback blob, so we can validate it on the way
 * back out of the DB (JSONB -> unknown -> JustificationFeedback).
 */
export const StoredFeedback = z.object({
  scores: z
    .array(
      z.object({
        criterion: z.string(),
        awarded: z.number().int().nonnegative(),
        max_points: z.number().int().nonnegative(),
        comment: z.string().optional(),
      }),
    )
    .min(1),
  comment: z.string(),
  total_awarded: z.number().int().nonnegative(),
  total_possible: z.number().int().nonnegative(),
});
