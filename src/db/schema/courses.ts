import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";

/**
 * Case-set research label (AIS-83 Phase 2). Independent from `cohortTag`
 * (which drives the pre/post dashboard delta). `study_label` is the research
 * grouping surfaced in research exports and codebooks.
 */
export const caseSetStudyLabelEnum = pgEnum("case_set_study_label", [
  "pre_test",
  "post_test",
  "practice",
]);

/**
 * Cohort tag used by the faculty dashboard's pre/post comparison (AIS-10).
 * Null is "untagged" — the default and the common case. Only one `pre` and
 * one `post` case set should be tagged per faculty workflow; the dashboard
 * surfaces a delta only when both are present inside the same course.
 */
export const caseSetCohortTagEnum = pgEnum("case_set_cohort_tag", ["pre", "post"]);

/**
 * Case-type discriminator for a case_set. `ai_second_opinion` is the
 * original AIS case flow (one row = one case in the `cases` table). `scribe_check`
 * is the Scribe Check flow (one row = one case in `scribe_cases`). A set is
 * single-type; mixed sets are rejected at the API layer.
 */
export const caseSetCaseTypeEnum = pgEnum("case_set_case_type", [
  "ai_second_opinion",
  "scribe_check",
]);

/**
 * Faculty-owned course. Students join via `joinCode` (short, uppercase, no
 * confusables). Archive instead of delete so historical attempts remain
 * attributable.
 */
export const courses = pgTable(
  "courses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    facultyUserId: uuid("faculty_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    term: text("term"),
    joinCode: text("join_code").notNull(),
    // Research study labels (AIS-83 Phase 2). All nullable so existing courses
    // keep working. When researchEnabled=true, enrolling students must land on
    // the one-time consent screen before attempting cases.
    termLabel: text("term_label"),
    program: text("program"),
    level: text("level"),
    irbProtocolNumber: text("irb_protocol_number"),
    researchEnabled: boolean("research_enabled").notNull().default(false),
    consentText: text("consent_text"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
  },
  (t) => ({
    joinCodeIdx: uniqueIndex("courses_join_code_idx").on(t.joinCode),
    facultyIdx: index("courses_faculty_user_id_idx").on(t.facultyUserId),
  }),
);

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    studentUserId: uuid("student_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    courseStudentIdx: uniqueIndex("enrollments_course_student_idx").on(
      t.courseId,
      t.studentUserId,
    ),
    studentIdx: index("enrollments_student_idx").on(t.studentUserId),
  }),
);

/**
 * Named, orderable collection of published cases. `noneFractionBp` is the
 * fraction of NONE-error cases in the set at save time, stored as basis
 * points (0–10000) so we don't need numeric. Recomputed on edit.
 */
export const caseSets = pgTable(
  "case_sets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    facultyUserId: uuid("faculty_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    noneFractionBp: integer("none_fraction_bp").notNull().default(0),
    cohortTag: caseSetCohortTagEnum("cohort_tag"),
    // Research study grouping (AIS-83 Phase 2). Independent from cohortTag.
    // Surfaced in research export codebook and case_sets.csv.
    studyLabel: caseSetStudyLabelEnum("study_label"),
    // Discriminator: which case table this set references. Single-type per set.
    caseType: caseSetCaseTypeEnum("case_type").notNull().default("ai_second_opinion"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    facultyIdx: index("case_sets_faculty_user_id_idx").on(t.facultyUserId),
    noneFractionRange: check(
      "case_sets_none_fraction_bp_range",
      sql`${t.noneFractionBp} BETWEEN 0 AND 10000`,
    ),
  }),
);

export const caseSetCases = pgTable(
  "case_set_cases",
  {
    caseSetId: uuid("case_set_id")
      .notNull()
      .references(() => caseSets.id, { onDelete: "cascade" }),
    // No FK on case_id — a case set can reference either `cases` (AI Second
    // Opinion) or `scribe_cases` (Scribe Check). The `case_sets.case_type`
    // discriminator names the correct table; callers pick the join at query
    // time. See drizzle/0013_case_set_cases_multi_type.sql.
    caseId: uuid("case_id").notNull(),
    orderIndex: integer("order_index").notNull().default(0),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.caseSetId, t.caseId] }),
    setOrderIdx: index("case_set_cases_set_order_idx").on(t.caseSetId, t.orderIndex),
  }),
);

export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    caseSetId: uuid("case_set_id")
      .notNull()
      .references(() => caseSets.id, { onDelete: "restrict" }),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    assignedAt: timestamp("assigned_at", { withTimezone: true }).notNull().defaultNow(),
    assignedByUserId: uuid("assigned_by_user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
  },
  (t) => ({
    courseSetIdx: uniqueIndex("assignments_course_set_idx").on(t.courseId, t.caseSetId),
    courseIdx: index("assignments_course_idx").on(t.courseId),
  }),
);

export type CourseRow = typeof courses.$inferSelect;
export type EnrollmentRow = typeof enrollments.$inferSelect;
export type CaseSetRow = typeof caseSets.$inferSelect;
export type CaseSetCaseRow = typeof caseSetCases.$inferSelect;
export type AssignmentRow = typeof assignments.$inferSelect;
