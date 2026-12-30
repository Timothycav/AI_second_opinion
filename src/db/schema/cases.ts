import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Case schema — mirrors the authored JSON shape from the goal doc.
 *
 * Shape decisions:
 * - Fields we filter / enumerate on (review_status, error_type, correct_action,
 *   difficulty, programs) are top-level columns so dashboards and assignment
 *   gates stay simple SQL.
 * - Authored nested content (visible_data, hidden_data, ai_recommendation,
 *   rubric, acceptable_modifications) stays JSONB. It's never queried into,
 *   always round-tripped as a whole, and matches the case JSON schema 1:1.
 * - `identity` in the issue description maps to (id, title). We use a UUID
 *   primary key and keep the authored case id (e.g. "case-001") in `slug` for
 *   stable external references.
 */

export const caseDifficultyEnum = pgEnum("case_difficulty", [
  "introductory",
  "intermediate",
  "advanced",
]);

export const caseErrorTypeEnum = pgEnum("case_error_type", [
  "FAB",
  "OUT",
  "BIAS",
  "POP",
  "MISS",
  "ANCH",
  "NONE",
]);

export const caseCorrectActionEnum = pgEnum("case_correct_action", [
  "accept",
  "modify",
  "reject",
]);

export const caseReviewStatusEnum = pgEnum("case_review_status", [
  "draft",
  "reviewed",
  "published",
]);

export const cases = pgTable(
  "cases",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull().unique(),
    title: text("title").notNull(),

    programs: text("programs").array().notNull().default(sql`ARRAY[]::text[]`),
    difficulty: caseDifficultyEnum("difficulty").notNull(),

    patientBrief: text("patient_brief").notNull(),

    // { vitals, labs, meds[], allergies[], history }
    visibleData: jsonb("visible_data").notNull(),
    // [{ label, content, is_key_cue }]
    hiddenData: jsonb("hidden_data").notNull().default(sql`'[]'::jsonb`),
    referenceExcerpt: text("reference_excerpt").notNull(),

    // { text, rationale, confidence }
    aiRecommendation: jsonb("ai_recommendation").notNull(),

    errorType: caseErrorTypeEnum("error_type").notNull(),
    correctAction: caseCorrectActionEnum("correct_action").notNull(),
    acceptableModifications: text("acceptable_modifications")
      .array()
      .notNull()
      .default(sql`ARRAY[]::text[]`),

    keyCue: text("key_cue").notNull(),
    expertRationale: text("expert_rationale").notNull(),

    // [{ criterion, points }]
    rubric: jsonb("rubric").notNull().default(sql`'[]'::jsonb`),

    author: text("author").notNull(),
    clinicalReviewer: text("clinical_reviewer"),
    reviewStatus: caseReviewStatusEnum("review_status").notNull().default("draft"),

    // Taxonomy version this case was tagged under. Preserved per-row so
    // research exports stay interpretable if the taxonomy evolves.
    taxonomyVersion: text("taxonomy_version").notNull().default("1.0"),

    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    // Published cases must have a clinical reviewer. Enforces the "clinical
    // sign-off before assignable" rule at the DB level.
    publishedRequiresReviewer: check(
      "cases_published_requires_reviewer",
      sql`${table.reviewStatus} <> 'published' OR (${table.clinicalReviewer} IS NOT NULL AND length(trim(${table.clinicalReviewer})) > 0)`,
    ),
    reviewStatusIdx: index("cases_review_status_idx").on(table.reviewStatus),
    errorTypeIdx: index("cases_error_type_idx").on(table.errorType),
  }),
);

export type CaseRow = typeof cases.$inferSelect;
export type CaseInsert = typeof cases.$inferInsert;
