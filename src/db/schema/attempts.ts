import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { cases } from "./cases";

/**
 * Attempts = one student's single pass through one case.
 *
 * Decision fields are nullable because the row is created when the student
 * first opens the case and only filled in at submit. Once `submittedAt` is
 * set the attempt is terminal — follow-up re-takes get a new row.
 */

export const attemptDecisionEnum = pgEnum("attempt_decision", [
  "accept",
  "modify",
  "reject",
]);

export const attempts = pgTable(
  "attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    caseId: uuid("case_id")
      .notNull()
      .references(() => cases.id, { onDelete: "restrict" }),

    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),

    decision: attemptDecisionEnum("decision"),
    modificationText: text("modification_text"),
    justification: text("justification"),
    justificationWordCount: integer("justification_word_count"),

    // AIS-8 debrief fields. Populated at submit time.
    // decisionCorrect: deterministic score vs. authored correct_action +
    // acceptable_modifications. Null until the attempt is submitted.
    decisionCorrect: integer("decision_correct"), // 0/1; nullable pre-submit
    decisionScoreReason: text("decision_score_reason"),
    // justificationFeedback: LLM-graded rubric scores + coaching comment.
    // Null if the LLM call failed (feedback unavailable) — submit still
    // succeeds. See justificationFeedbackStatus for the typed reason.
    justificationFeedback: jsonb("justification_feedback"),
    justificationFeedbackStatus: text("justification_feedback_status"),
  },
  (t) => ({
    userIdx: index("attempts_user_id_idx").on(t.userId),
    caseIdx: index("attempts_case_id_idx").on(t.caseId),
    userCaseStartedIdx: index("attempts_user_case_started_idx").on(
      t.userId,
      t.caseId,
      t.startedAt,
    ),
    // Submitted attempts must have decision + justification. The word-count
    // range is also enforced by the API; keeping the bound here means a bad
    // direct insert cannot slip through.
    submittedShape: check(
      "attempts_submitted_shape",
      sql`${t.submittedAt} IS NULL
         OR (
           ${t.decision} IS NOT NULL
           AND ${t.justification} IS NOT NULL
           AND ${t.justificationWordCount} BETWEEN 50 AND 250
         )`,
    ),
    // If decision=modify we need a non-empty modification_text.
    modifyRequiresText: check(
      "attempts_modify_requires_text",
      sql`${t.decision} <> 'modify'
         OR (${t.modificationText} IS NOT NULL AND length(trim(${t.modificationText})) > 0)`,
    ),
  }),
);

export type AttemptRow = typeof attempts.$inferSelect;
export type AttemptInsert = typeof attempts.$inferInsert;

/**
 * Every student action during the attempt is logged here. Kept as an append-
 * only table so the metric dashboards (AIS-9) can replay the full session.
 *
 * `kind` is a free-form text column rather than an enum so we can add new
 * event kinds (e.g. a new chat subtype) without a migration — the set of
 * known kinds lives in code (see LogEventKind in lib/attempts).
 */
export const attemptEvents = pgTable(
  "attempt_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => attempts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    attemptIdx: index("attempt_events_attempt_id_idx").on(t.attemptId, t.occurredAt),
  }),
);

export type AttemptEventRow = typeof attemptEvents.$inferSelect;
export type AttemptEventInsert = typeof attemptEvents.$inferInsert;
