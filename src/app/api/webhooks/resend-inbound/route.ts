import { NextResponse, type NextRequest } from "next/server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db/client";
import { inboundEmails } from "@/db/schema";
import { env } from "@/env";
import { firePaperclipRoutine } from "@/lib/server/webhooks/paperclip-routine";
import { fetchInboundContent } from "@/lib/server/webhooks/resend-inbound-content";
import { readSvixHeaders, verifySvixSignature } from "@/lib/server/webhooks/svix-verify";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * AIS-40: Resend Inbound (replies@myai2ndopinion.com) → Paperclip routine fire.
 *
 * Flow:
 *   1. Verify Svix signature on the raw body.
 *   2. Parse the email.received envelope (metadata only — body is NOT in the webhook).
 *   3. Upsert into `inbound_emails` keyed on message_id for idempotency.
 *      If we've already stored this message_id, short-circuit with 200.
 *   4. Fetch the full body from Resend's `/emails/receiving/{id}` endpoint.
 *   5. Fire the CMO routine with parsed fields + body. On success, mark forwardedAt.
 *      On failure, leave the row in place so a replay job can retry.
 *
 * We return 200 for every "we've seen it, safe to stop retrying" outcome,
 * including dup / forward-pending. We only return 5xx when a transient
 * server-side error means Resend SHOULD retry (e.g. DB write failed).
 */

const EmailReceivedBody = z.object({
  type: z.string(),
  created_at: z.string().optional(),
  data: z.object({
    email_id: z.string(),
    created_at: z.string().optional(),
    from: z.string().optional().default(""),
    to: z.array(z.string()).optional().default([]),
    cc: z.array(z.string()).optional().default([]),
    bcc: z.array(z.string()).optional().default([]),
    subject: z.string().optional().nullable(),
    message_id: z.string().optional().nullable(),
    received_for: z.array(z.string()).optional().default([]),
  }),
});

// AIS-76: Only fire the CMO routine when an inbound email is addressed to one
// of our actual reply mailboxes. Everything else (DMARC aggregate reports,
// postmaster bounces, etc.) is still archived to `inbound_emails` for audit
// but does not wake an agent. Extend this list when we add new send-from
// addresses (e.g. `student@` for lifecycle emails).
const REPLY_ADDRESSES: ReadonlySet<string> = new Set([
  "replies@myai2ndopinion.com",
  "noreply@myai2ndopinion.com",
]);

function extractEmail(addr: string): string {
  // Resend normally delivers bare addresses, but defend against
  // "Full Name <user@host>" forms.
  const m = addr.match(/<([^>]+)>/);
  return (m ? m[1]! : addr).trim().toLowerCase();
}

function hasReplyRecipient(
  to: readonly string[],
  cc: readonly string[],
  bcc: readonly string[],
): boolean {
  for (const addr of [...to, ...cc, ...bcc]) {
    if (REPLY_ADDRESSES.has(extractEmail(addr))) return true;
  }
  return false;
}

function headerLookup(req: NextRequest) {
  return (name: string) => req.headers.get(name);
}

async function fetchInReplyToFromHeaders(
  headers: Record<string, string> | null,
): Promise<string | null> {
  if (!headers) return null;
  // Header names are case-insensitive; Resend normalizes to lowercase but
  // defend against either shape.
  for (const key of ["in-reply-to", "In-Reply-To"]) {
    if (headers[key]) return headers[key];
  }
  return null;
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();

  // 1. Verify signature.
  if (!env.RESEND_INBOUND_SIGNING_SECRET) {
    console.error("[resend-inbound] RESEND_INBOUND_SIGNING_SECRET not set");
    return NextResponse.json({ error: "server not configured" }, { status: 500 });
  }
  const sigResult = verifySvixSignature({
    rawBody,
    headers: readSvixHeaders(headerLookup(req)),
    signingSecret: env.RESEND_INBOUND_SIGNING_SECRET,
  });
  if (!sigResult.ok) {
    console.warn(`[resend-inbound] signature rejected: ${sigResult.reason}`);
    return NextResponse.json({ error: "invalid signature" }, { status: 401 });
  }

  // 2. Parse envelope.
  let envelope: z.infer<typeof EmailReceivedBody>;
  try {
    envelope = EmailReceivedBody.parse(JSON.parse(rawBody));
  } catch (err) {
    console.warn("[resend-inbound] bad payload:", err);
    return NextResponse.json({ error: "invalid payload" }, { status: 400 });
  }
  if (envelope.type !== "email.received") {
    // We only subscribe to email.received, but Resend may deliver other
    // events if the webhook subscription is changed. Accept and ignore.
    return NextResponse.json({ ok: true, ignored: envelope.type }, { status: 200 });
  }
  const data = envelope.data;
  // Resend may omit message_id for odd senders; fall back to the resend email_id
  // so idempotency still holds. (Gives us dedup per delivery at minimum.)
  const messageId = data.message_id || `resend:${data.email_id}`;

  // 3. Dedup by message_id. If we've already stored it, acknowledge and stop.
  const existing = await db()
    .select({
      id: inboundEmails.id,
      forwardedAt: inboundEmails.forwardedAt,
    })
    .from(inboundEmails)
    .where(eq(inboundEmails.messageId, messageId))
    .limit(1);
  if (existing.length > 0) {
    return NextResponse.json(
      { ok: true, duplicate: true, id: existing[0]!.id, forwarded: !!existing[0]!.forwardedAt },
      { status: 200 },
    );
  }

  // 4. Fetch the full body from Resend.
  let content: Awaited<ReturnType<typeof fetchInboundContent>>;
  try {
    content = await fetchInboundContent(data.email_id);
  } catch (err) {
    console.error("[resend-inbound] content fetch failed:", err);
    // Transient — tell Resend to retry.
    return NextResponse.json({ error: "content fetch failed" }, { status: 502 });
  }

  const inReplyTo = await fetchInReplyToFromHeaders(content.headers);

  // 5. Persist. If a concurrent delivery raced us to the unique index, treat
  //    the ON CONFLICT DO NOTHING result as a duplicate and acknowledge.
  const inserted = await db()
    .insert(inboundEmails)
    .values({
      resendEmailId: data.email_id,
      messageId,
      inReplyTo,
      fromAddress: data.from,
      toAddresses: data.to,
      subject: data.subject ?? null,
      textBody: content.text,
      htmlBody: content.html,
      headers: content.headers,
      receivedAt: data.created_at ? new Date(data.created_at) : new Date(),
    })
    .onConflictDoNothing({ target: inboundEmails.messageId })
    .returning({ id: inboundEmails.id });

  if (inserted.length === 0) {
    return NextResponse.json({ ok: true, raceDuplicate: true }, { status: 200 });
  }
  const rowId = inserted[0]!.id;

  // AIS-76: Allow-list — only wake the CMO when a real reply mailbox is a
  // recipient. Admin/transactional traffic (DMARC, postmaster, bounces) is
  // archived above but short-circuits here. Mark `forwardedAt` so a future
  // drain job won't retry.
  if (!hasReplyRecipient(data.to, data.cc, data.bcc)) {
    const allRecipients = [...data.to, ...data.cc, ...data.bcc].join(", ");
    await db()
      .update(inboundEmails)
      .set({
        forwardedAt: new Date(),
        forwardError: `skipped: no reply-mailbox recipient (${allRecipients})`,
      })
      .where(eq(inboundEmails.id, rowId));
    return NextResponse.json(
      { ok: true, id: rowId, skipped: "non-reply-recipient" },
      { status: 200 },
    );
  }

  // 6. Fire the Paperclip routine so CMO wakes with this reply.
  const fire = await firePaperclipRoutine({
    source: "resend-inbound",
    inboundEmailId: rowId,
    resendEmailId: data.email_id,
    messageId,
    inReplyTo,
    from: data.from,
    to: data.to,
    cc: data.cc,
    subject: data.subject ?? null,
    text: content.text,
    html: content.html,
    receivedAt: data.created_at ?? new Date().toISOString(),
  });

  if (fire.ok) {
    await db()
      .update(inboundEmails)
      .set({
        forwardedAt: new Date(),
        forwardAttempts: sql`${inboundEmails.forwardAttempts} + 1`,
        forwardError: null,
      })
      .where(eq(inboundEmails.id, rowId));
    return NextResponse.json(
      { ok: true, id: rowId, forwarded: true },
      { status: 200 },
    );
  }

  // Routine fire failed — row stays queued for a drain job to retry. Still
  // return 200 so Resend doesn't keep hammering us; the email is durably
  // stored and will be forwarded on replay.
  const errMsg = `routine fire failed: HTTP ${fire.status} ${fire.body.slice(0, 500)}`;
  console.error("[resend-inbound]", errMsg);
  await db()
    .update(inboundEmails)
    .set({
      forwardAttempts: sql`${inboundEmails.forwardAttempts} + 1`,
      forwardError: errMsg,
    })
    .where(eq(inboundEmails.id, rowId));
  return NextResponse.json(
    { ok: true, id: rowId, forwarded: false, error: errMsg },
    { status: 200 },
  );
}
