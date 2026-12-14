import "server-only";

import { env } from "@/env";

export type MagicLinkEmailParams = {
  to: string;
  url: string;
};

/**
 * Sends a magic-link email. If RESEND_API_KEY is absent (fresh dev clone)
 * the URL is logged to stdout instead so the flow is still usable end-to-end
 * without a live Resend account.
 */
export async function sendMagicLinkEmail(params: MagicLinkEmailParams): Promise<void> {
  const { to, url } = params;
  const subject = "Your AI Second Opinion sign-in link";
  const text = [
    "Click the link below to sign in to AI Second Opinion.",
    "",
    url,
    "",
    "This link expires in 15 minutes and can only be used once.",
    "If you did not request it, ignore this email.",
  ].join("\n");

  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    console.info(
      `[magic-link] RESEND_API_KEY or EMAIL_FROM not set — printing link instead:\n` +
        `  to: ${to}\n  url: ${url}`,
    );
    return;
  }

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: [to],
      subject,
      text,
    }),
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "<no body>");
    throw new Error(`Resend send failed ${resp.status}: ${body}`);
  }
}
