import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";

import { db } from "@/db/client";
import { waitlistSignups } from "@/db/schema";
import {
  UTM_ATTRIBUTION_COOKIE,
  parseUtmCookieValue,
  utmAttributionToRow,
} from "@/lib/server/analytics/utm";
import { sendWaitlistConfirmationEmail } from "@/lib/server/email/waitlist-email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const WaitlistBody = z.object({
  email: z
    .string()
    .email()
    .max(320)
    .refine((v) => v.toLowerCase().trim().endsWith(".edu"), {
      message: "A .edu email address is required.",
    })
    .transform((v) => v.toLowerCase().trim()),
  name: z
    .string()
    .min(1)
    .max(200)
    .transform((v) => v.trim()),
  role: z.enum(["faculty", "student"]),
  institution: z
    .string()
    .max(200)
    .transform((v) => v.trim())
    .optional(),
  courseName: z
    .string()
    .max(200)
    .transform((v) => v.trim())
    .optional(),
  interestNotes: z
    .string()
    .max(500)
    .transform((v) => v.trim())
    .optional(),
});

export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = WaitlistBody.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { error: first?.message ?? "Invalid request." },
      { status: 422 },
    );
  }

  const jar = await cookies();
  const utmRaw = jar.get(UTM_ATTRIBUTION_COOKIE)?.value;
  const utm = utmAttributionToRow(parseUtmCookieValue(utmRaw));

  try {
    const result = await db()
      .insert(waitlistSignups)
      .values({ ...parsed.data, ...utm })
      .onConflictDoNothing()
      .returning({ id: waitlistSignups.id });

    if (result.length === 0) {
      // Email already on waitlist — silent success to avoid enumeration.
      return NextResponse.json({ ok: true }, { status: 201 });
    }
  } catch (err) {
    console.error("[waitlist] insert failed", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }

  // Fire-and-forget; don't fail the signup if email fails.
  sendWaitlistConfirmationEmail({
    to: parsed.data.email,
    name: parsed.data.name,
    role: parsed.data.role,
  }).catch((err) => {
    console.error("[waitlist] confirmation email failed:", err);
  });

  return NextResponse.json({ ok: true }, { status: 201 });
}
