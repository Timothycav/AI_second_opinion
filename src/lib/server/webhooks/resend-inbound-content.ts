import "server-only";

import { env } from "@/env";

/**
 * Resend's `email.received` webhook includes only metadata — body text, html,
 * and full headers must be fetched from the API after the webhook fires.
 * Docs: https://resend.com/docs/dashboard/receiving/get-email-content
 */

export type ResendInboundContent = {
  text: string | null;
  html: string | null;
  headers: Record<string, string> | null;
};

export async function fetchInboundContent(
  resendEmailId: string,
): Promise<ResendInboundContent> {
  if (!env.RESEND_API_KEY) {
    throw new Error("RESEND_API_KEY not set; cannot fetch inbound email body.");
  }
  const url = `https://api.resend.com/emails/receiving/${encodeURIComponent(resendEmailId)}`;
  const resp = await fetch(url, {
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}` },
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "<no body>");
    throw new Error(
      `Resend get-received-email failed ${resp.status} for ${resendEmailId}: ${body}`,
    );
  }
  const json = (await resp.json()) as Partial<ResendInboundContent>;
  return {
    text: json.text ?? null,
    html: json.html ?? null,
    headers: (json.headers as Record<string, string> | undefined) ?? null,
  };
}
