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
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";

/**
 * Scribe Check — a second case-type parallel to the existing AI Second
 * Opinion cases. Kept in its own tables so the JSONB shape (transcript,
 * gold_note, planted_errors) can evolve without touching the classic
 * `cases` row shape. The `case_sets.case_type` column (added in
 * 0011_scribe_check.sql) ties a case_set to exactly one type.
 */

export const scribeNoteTypeEnum = pgEnum("scribe_note_type", [
  "soap",
  "discharge_summary",
  "progress_note",
  "handoff",
  "other",
  "nursing_shift",
  "sbar",
]);

export const scribeReviewStatusEnum = pgEnum("scribe_review_status", [
  "draft",
  "reviewed",
  "published",
]);

export const scribeSeverityEnum = pgEnum("scribe_severity", [
  "minor",
  "moderate",
  "critical",
]);

export const scribeCorrectionVerdictEnum = pgEnum("scribe_correction_verdict", [
  "correct",
  "partially_correct",
  "incorrect",
  "not_attempted",
]);

export const scribeJudgeStatusEnum = pgEnum("scribe_judge_status", [
  "ok",
  "invalid_json",
  "llm_error",
  "skipped",
]);

export const scribeCases = pgTable(
  "scribe_cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),

    programs: text("programs").array().notNull().default(sql`ARRAY[]::text[]`),
    noteType: scribeNoteTypeEnum("note_type").notNull(),
    studentRole: text("student_role").notNull(),
    setting: text("setting").notNull(),
    patientBrief: text("patient_brief").notNull(),

    // [{ line, speaker, text }]
    transcript: jsonb("transcript").notNull(),
    goldNote: text("gold_note").notNull(),
    // [{ id, gold_text, error_text, code, subtype, severity,
    //    transcript_lines, teaching_point }]
    plantedErrors: jsonb("planted_errors").notNull().default(sql`'[]'::jsonb`),

    // True if this case has no planted errors — exercises the "don't
    // over-flag a good draft" signal (AC2). When true, plantedErrors must be [].
    cleanNote: integer("clean_note").notNull().default(0),

    taxonomyVersion: text("taxonomy_version").notNull().default("1.0"),
    author: text("author").notNull(),
    clinicalReviewer: text("clinical_reviewer"),
    reviewStatus: scribeReviewStatusEnum("review_status").notNull().default("draft"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    reviewStatusIdx: index("scribe_cases_review_status_idx").on(t.reviewStatus),
    publishedRequiresReviewer: check(
      "scribe_cases_published_requires_reviewer",
      sql`${t.reviewStatus} <> 'published' OR (${t.clinicalReviewer} IS NOT NULL AND length(trim(${t.clinicalReviewer})) > 0)`,
    ),
    cleanNoteShape: check(
      "scribe_cases_clean_note_shape",
      sql`${t.cleanNote} IN (0, 1) AND (${t.cleanNote} = 0 OR jsonb_array_length(${t.plantedErrors}) = 0)`,
    ),
  }),
);

export type ScribeCaseRow = typeof scribeCases.$inferSelect;
export type ScribeCaseInsert = typeof scribeCases.$inferInsert;

export const scribeAttempts = pgTable(
  "scribe_attempts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    caseId: uuid("case_id")
      .notNull()
      .references(() => scribeCases.id, { onDelete: "restrict" }),

    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),

    confidenceRating: integer("confidence_rating"), // 1..5
    timeToSignSeconds: integer("time_to_sign_seconds"),
    signed: integer("signed").notNull().default(0), // 0/1
    signedWithCriticalError: integer("signed_with_critical_error"), // null pre-sign
  },
  (t) => ({
    userIdx: index("scribe_attempts_user_id_idx").on(t.userId),
    caseIdx: index("scribe_attempts_case_id_idx").on(t.caseId),
    userCaseStartedIdx: index("scribe_attempts_user_case_started_idx").on(
      t.userId,
      t.caseId,
      t.startedAt,
    ),
    confidenceRange: check(
      "scribe_attempts_confidence_range",
      sql`${t.confidenceRating} IS NULL OR ${t.confidenceRating} BETWEEN 1 AND 5`,
    ),
  }),
);

export type ScribeAttemptRow = typeof scribeAttempts.$inferSelect;
export type ScribeAttemptInsert = typeof scribeAttempts.$inferInsert;

export const scribeFlags = pgTable(
  "scribe_flags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => scribeAttempts.id, { onDelete: "cascade" }),

    // Span on the AI draft (character offsets). For insertion markers
    // (omissions), spanStart === spanEnd and insertionAnchor is set to the
    // draft line number the student is flagging "before".
    spanStart: integer("span_start").notNull(),
    spanEnd: integer("span_end").notNull(),
    insertionAnchor: integer("insertion_anchor"),

    // Student-chosen taxonomy code (FAB/OUT/BIAS/POP/MISS/ANCH) and optional
    // free-text subtype (e.g. "wrong laterality").
    code: text("code").notNull(),
    subtype: text("subtype"),
    severity: scribeSeverityEnum("severity").notNull(),

    correction: text("correction").notNull(),
    evidenceLine: integer("evidence_line"),

    // Populated by scoring; null = false flag (no matching planted error).
    matchedErrorId: text("matched_error_id"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    attemptIdx: index("scribe_flags_attempt_id_idx").on(t.attemptId),
    spanShape: check(
      "scribe_flags_span_shape",
      sql`${t.spanStart} >= 0 AND ${t.spanEnd} >= ${t.spanStart}`,
    ),
  }),
);

export type ScribeFlagRow = typeof scribeFlags.$inferSelect;
export type ScribeFlagInsert = typeof scribeFlags.$inferInsert;

export const scribeErrorScores = pgTable(
  "scribe_error_scores",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => scribeAttempts.id, { onDelete: "cascade" }),
    errorId: text("error_id").notNull(), // planted_errors[].id from the case JSON
    caught: integer("caught").notNull(), // 0/1
    typeMatch: integer("type_match").notNull().default(0), // 0/1
    severityMatch: integer("severity_match").notNull().default(0), // 0/1
    correctionVerdict: scribeCorrectionVerdictEnum("correction_verdict")
      .notNull()
      .default("not_attempted"),
    correctionRationale: text("correction_rationale"),
    judgeStatus: scribeJudgeStatusEnum("judge_status").notNull().default("skipped"),
  },
  (t) => ({
    attemptErrorIdx: uniqueIndex("scribe_error_scores_attempt_error_idx").on(
      t.attemptId,
      t.errorId,
    ),
  }),
);

export type ScribeErrorScoreRow = typeof scribeErrorScores.$inferSelect;
export type ScribeErrorScoreInsert = typeof scribeErrorScores.$inferInsert;

export const scribeAttemptEvents = pgTable(
  "scribe_attempt_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    attemptId: uuid("attempt_id")
      .notNull()
      .references(() => scribeAttempts.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    payload: jsonb("payload").notNull().default(sql`'{}'::jsonb`),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    attemptIdx: index("scribe_attempt_events_attempt_id_idx").on(
      t.attemptId,
      t.occurredAt,
    ),
  }),
);

export type ScribeAttemptEventRow = typeof scribeAttemptEvents.$inferSelect;
export type ScribeAttemptEventInsert = typeof scribeAttemptEvents.$inferInsert;
