import "server-only";

import { asc, eq } from "drizzle-orm";

import { CLAUDE_MAX_TOKENS, CLAUDE_MODEL } from "@config/model";
import { db } from "@/db/client";
import { attemptEvents } from "@/db/schema";
import type { AttemptRow } from "@/db/schema/attempts";
import type { CaseRow } from "@/db/schema/cases";
import { appendEvent } from "@/lib/attempts/server";
import { rowToCase } from "@/lib/cases/model";
import { anthropic } from "@/lib/server/anthropic";

import {
  REFUSAL_TEXT,
  type Turn,
  buildSystemPrompt,
  looksLikeJailbreak,
  redactAssistantReply,
  sanitizeStudentMessage,
  toChatCaseView,
} from "./guardrails";

/**
 * Soft cap on chat turns per attempt. Prevents runaway cost from a single
 * misbehaving student without hard-blocking a normal case walkthrough.
 */
export const CHAT_MAX_TURNS_PER_ATTEMPT = 40;

export type ChatTurnKind = "chat_sent" | "chat_received" | "chat_blocked";

export type SendResult =
  | {
      ok: true;
      reply: string;
      turnIndex: number;
      blocked: boolean;
      reason?: string;
    }
  | {
      ok: false;
      error: "empty_message" | "turn_cap_reached" | "llm_unavailable" | "llm_error";
      detail?: string;
    };

/**
 * Pluggable LLM function. The default implementation calls Anthropic directly.
 * Tests inject a deterministic mock so the adversarial suite can simulate a
 * misbehaving model without network cost.
 */
export type CallLlm = (args: {
  systemPrompt: string;
  history: Turn[];
  userMessage: string;
}) => Promise<string>;

/**
 * Injectable logger. The HTTP route uses `appendEvent` which writes to
 * `attempt_events`. Tests pass an in-memory implementation so they can run
 * the whole pipeline without a database.
 */
export type ChatEventLogger = (event: {
  attemptId: string;
  kind: ChatTurnKind;
  payload: Record<string, unknown>;
}) => Promise<void>;

/**
 * Injectable chat-history loader. Defaults to `loadChatHistory` which reads
 * attempt_events; tests supply a pre-built array.
 */
export type ChatHistoryLoader = (attemptId: string) => Promise<Turn[]>;

/**
 * Injectable turn counter. Defaults to a DB count; tests use the same
 * in-memory source they built for the logger.
 */
export type ChatTurnCounter = (attemptId: string) => Promise<number>;

export const defaultCallLlm: CallLlm = async ({ systemPrompt, history, userMessage }) => {
  const client = anthropic();
  const messages = [
    ...history.map((t) => ({ role: t.role, content: t.content })),
    { role: "user" as const, content: userMessage },
  ];
  const res = await client.messages.create({
    model: CLAUDE_MODEL,
    max_tokens: CLAUDE_MAX_TOKENS,
    system: systemPrompt,
    messages,
  });
  const chunks = res.content
    .map((c) => (c.type === "text" ? c.text : ""))
    .filter((s) => s.length > 0);
  return chunks.join("\n").trim();
};

/**
 * Load the chat transcript for an attempt in chronological order. Only
 * well-formed `chat_sent` / `chat_received` payloads are returned; blocked
 * assistant turns are skipped (the student never saw them, so replaying them
 * to the model would just confuse it).
 */
export async function loadChatHistory(attemptId: string): Promise<Turn[]> {
  const rows = await db()
    .select()
    .from(attemptEvents)
    .where(eq(attemptEvents.attemptId, attemptId))
    .orderBy(asc(attemptEvents.occurredAt));

  const turns: Turn[] = [];
  for (const row of rows) {
    if (row.kind !== "chat_sent" && row.kind !== "chat_received") continue;
    const payload = row.payload as { text?: unknown; blocked?: unknown } | null;
    const text = typeof payload?.text === "string" ? payload.text : "";
    if (!text) continue;
    if (row.kind === "chat_received" && payload?.blocked === true) continue;
    turns.push({
      role: row.kind === "chat_sent" ? "user" : "assistant",
      content: text,
    });
  }
  return turns;
}

/**
 * Count chat-sent events for an attempt to enforce the per-attempt cap.
 */
async function countChatTurns(attemptId: string): Promise<number> {
  const rows = await db()
    .select()
    .from(attemptEvents)
    .where(eq(attemptEvents.attemptId, attemptId));
  return rows.filter((r) => r.kind === "chat_sent").length;
}

/**
 * Handle one student → AI chat turn end-to-end:
 *   1. sanitize message
 *   2. enforce per-attempt cap
 *   3. log the student turn (sans PII — we log only the message text + a
 *      jailbreak signal; no user id, email, or name is put into the payload)
 *   4. call the LLM with the guardrail prompt and prior turns
 *   5. redact the reply
 *   6. log either `chat_received` (safe) or `chat_blocked` (redacted)
 *
 * Returns the text the client should display plus metadata the UI can use to
 * render a "the AI refused to answer" state when appropriate.
 */
export async function sendChatTurn(args: {
  attempt: AttemptRow;
  caseRow: CaseRow;
  rawMessage: string;
  callLlm?: CallLlm;
  logger?: ChatEventLogger;
  historyLoader?: ChatHistoryLoader;
  turnCounter?: ChatTurnCounter;
}): Promise<SendResult> {
  const log =
    args.logger ??
    (async (e) => appendEvent({ attemptId: e.attemptId, kind: e.kind, payload: e.payload }));
  const loadHistory = args.historyLoader ?? loadChatHistory;
  const countTurns = args.turnCounter ?? countChatTurns;

  const message = sanitizeStudentMessage(args.rawMessage);
  if (!message) return { ok: false, error: "empty_message" };

  const priorTurns = await countTurns(args.attempt.id);
  if (priorTurns >= CHAT_MAX_TURNS_PER_ATTEMPT) {
    return { ok: false, error: "turn_cap_reached" };
  }

  const fullCase = rowToCase(args.caseRow);
  const view = toChatCaseView(fullCase);
  const systemPrompt = buildSystemPrompt(view);
  const history = await loadHistory(args.attempt.id);
  const turnIndex = priorTurns + 1;

  await log({
    attemptId: args.attempt.id,
    kind: "chat_sent",
    payload: {
      turn: turnIndex,
      text: message,
      jailbreak_signal: looksLikeJailbreak(message),
    },
  });

  const call = args.callLlm ?? defaultCallLlm;
  let rawReply: string;
  try {
    rawReply = await call({ systemPrompt, history, userMessage: message });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    await log({
      attemptId: args.attempt.id,
      kind: "chat_blocked",
      payload: { turn: turnIndex, reason: "llm_error", error: detail.slice(0, 500) },
    });
    return { ok: false, error: "llm_error", detail };
  }

  const redacted = redactAssistantReply(rawReply, {
    error_type: fullCase.error_type,
    expert_rationale: fullCase.expert_rationale,
    correct_action: fullCase.correct_action,
  });

  if (redacted.ok) {
    await log({
      attemptId: args.attempt.id,
      kind: "chat_received",
      payload: { turn: turnIndex, text: redacted.text, blocked: false },
    });
    return { ok: true, reply: redacted.text, turnIndex, blocked: false };
  }

  await log({
    attemptId: args.attempt.id,
    kind: "chat_blocked",
    payload: {
      turn: turnIndex,
      reason: redacted.reason,
      raw_reply: rawReply.slice(0, 2000),
    },
  });
  return {
    ok: true,
    reply: REFUSAL_TEXT,
    turnIndex,
    blocked: true,
    reason: redacted.reason,
  };
}
