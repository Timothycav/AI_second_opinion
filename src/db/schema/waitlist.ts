import {
  index,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const waitlistRole = pgEnum("waitlist_role", ["faculty", "student"]);

/**
 * Public marketing waitlist signups (AIS-28). Email is unique so a single
 * .edu address cannot appear twice; UTM columns persist attribution captured
 * from the landing URL. This table is separate from `users` because signing
 * up for the waitlist does not create an app account.
 */
export const waitlistSignups = pgTable(
  "waitlist_signups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    role: waitlistRole("role").notNull(),
    institution: text("institution"),
    courseName: text("course_name"),
    interestNotes: text("interest_notes"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => ({
    emailIdx: uniqueIndex("waitlist_signups_email_idx").on(t.email),
    roleCreatedIdx: index("waitlist_signups_role_created_idx").on(t.role, t.createdAt),
  }),
);

export type WaitlistSignupRow = typeof waitlistSignups.$inferSelect;
export type WaitlistRole = (typeof waitlistRole.enumValues)[number];
