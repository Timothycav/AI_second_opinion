import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";

import { db } from "@/db/client";
import { getSession } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (session.role !== "faculty") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const client = db();

  const [waitlistStats] = await client.execute(sql`
    SELECT
      COUNT(*)::int AS total,
      COUNT(*) FILTER (WHERE role = 'faculty')::int AS faculty,
      COUNT(*) FILTER (WHERE role = 'student')::int AS student,
      ROUND(
        100.0 * COUNT(*) FILTER (WHERE email ILIKE '%.edu')
        / NULLIF(COUNT(*), 0)
      )::int AS edu_pct
    FROM waitlist_signups
    WHERE created_at >= now() - interval '7 days'
  `);

  const [signupStats] = await client.execute(sql`
    SELECT COUNT(DISTINCT id)::int AS count
    FROM users
    WHERE first_seen_at >= now() - interval '7 days'
  `);

  const utmRows = await client.execute(sql`
    SELECT utm_source AS source, COUNT(*)::int AS count
    FROM users
    WHERE first_seen_at >= now() - interval '7 days'
      AND utm_source IS NOT NULL
    GROUP BY utm_source
    ORDER BY count DESC
  `);

  return NextResponse.json({
    waitlist: {
      total: (waitlistStats as Record<string, unknown>)?.total ?? 0,
      faculty: (waitlistStats as Record<string, unknown>)?.faculty ?? 0,
      student: (waitlistStats as Record<string, unknown>)?.student ?? 0,
      edu_pct: (waitlistStats as Record<string, unknown>)?.edu_pct ?? 0,
    },
    signups_via_magic_link: (signupStats as Record<string, unknown>)?.count ?? 0,
    by_utm_source: utmRows as Array<{ source: string; count: number }>,
  });
}
