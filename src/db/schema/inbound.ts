import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * AIS-40: archive of inbound emails received via Resend Inbound (replies@myai2ndopinion.com).
 *
 * Primary purpose is idempotency — Resend retries on non-2xx, and the Svix
 * delivery layer can also deliver duplicates. We key on `messageId` (RFC
 * Message-ID header) with a unique index so a repeat delivery resolves to the
 * same row and a second Paperclip routine fire is suppressed.
 *
 * Secondary purpose is a durable ledger: if the downstream Paperclip routine
 * is temporarily misconfigured we can replay the backlog by walking rows
 * where `forwardedAt` is null.
 */
export const inboundEmails = pgTable(
  "inbound_emails",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Resend's internal id for the received email (used to fetch body).
    resendEmailId: text("resend_email_id").notNull(),
    // RFC Message-ID header — the real idempotency key across retries.
    messageId: text("message_id").notNull(),
    inReplyTo: text("in_reply_to"),
    fromAddress: text("from_address").notNull(),
    toAddresses: jsonb("to_addresses").$type<string[]>().notNull(),
    subject: text("subject"),
    textBody: text("text_body"),
    htmlBody: text("html_body"),
    headers: jsonb("headers").$type<Record<string, string>>(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Non-null once the Paperclip routine fire returned 2xx.
    forwardedAt: timestamp("forwarded_at", { withTimezone: true }),
    forwardAttempts: integer("forward_attempts").notNull().default(0),
    forwardError: text("forward_error"),
  },
  (t) => ({
    messageIdIdx: uniqueIndex("inbound_emails_message_id_idx").on(t.messageId),
    receivedIdx: index("inbound_emails_received_idx").on(t.receivedAt),
    unforwardedIdx: index("inbound_emails_unforwarded_idx").on(t.forwardedAt),
  }),
);

export type InboundEmailRow = typeof inboundEmails.$inferSelect;
