import "server-only";

import { env } from "@/env";

export type WaitlistConfirmationParams = {
  to: string;
  name: string;
  role: "faculty" | "student";
};

export async function sendWaitlistConfirmationEmail(
  params: WaitlistConfirmationParams,
): Promise<void> {
  const { to, name, role } = params;
  const subject = "You're on the AI Second Opinion waitlist";
  const greeting = name.trim() ? `Hi ${name.trim().split(" ")[0]}` : "Hi there";
  const roleLabel = role === "faculty" ? "faculty" : "student";

  const text = [
    `${greeting},`,
    "",
    `Thanks for joining the AI Second Opinion ${roleLabel} waitlist. We're a small team building calibrated-trust practice for nursing, PA, and public-health students.`,
    "",
    "Here's what to expect:",
    "  - Spring 2027: pilot at a US nursing program.",
    "  - Summer 2027: faculty previews open.",
    "  - Fall 2027: self-serve student access opens.",
    "",
    "Reply to this email if you want to talk. A real person reads replies.",
    "",
    "— The AI Second Opinion team",
    "",
    "Fictional cases for education only. Not for clinical use.",
  ].join("\n");

  const from = env.EMAIL_FROM ?? "waitlist@ai-second-opinion.vercel.app";

  if (!env.RESEND_API_KEY) {
    console.info(
      `[waitlist-email] RESEND_API_KEY not set — printing instead:\n` +
        `  to: ${to}\n  subject: ${subject}`,
    );
    return;
  }

  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to: [to], subject, text }),
  });

  if (!resp.ok) {
    const body = await resp.text().catch(() => "<no body>");
    throw new Error(`Resend send failed ${resp.status}: ${body}`);
  }
}
