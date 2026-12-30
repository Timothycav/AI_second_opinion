import {
  boolean,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

import { users } from "./auth";
import { courses } from "./courses";

/**
 * Append-only consent ledger (AIS-83 Phase 2).
 *
 * One row per decision: enrolling in a research-enabled course writes the
 * first row, subsequent revokes/re-grants append new rows. Exports always
 * pick the most recent row per (user, course) — so historical consents stay
 * auditable without ever being overwritten.
 */
export const researchConsents = pgTable(
  "research_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id, { onDelete: "cascade" }),
    consented: boolean("consented").notNull(),
    // Snapshot of the exact consent text the user saw at the time they
    // decided. Preserves what they actually agreed to even if the course's
    // consent copy changes later.
    consentTextSnapshot: text("consent_text_snapshot").notNull(),
    // Snapshot of the research_id for this user at consent time. Lets the
    // audit log map back to the row set exported under that ID.
    researchIdSnapshot: text("research_id_snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    userCourseIdx: index("research_consents_user_course_idx").on(t.userId, t.courseId),
    courseIdx: index("research_consents_course_idx").on(t.courseId),
  }),
);

export type ResearchConsentRow = typeof researchConsents.$inferSelect;
