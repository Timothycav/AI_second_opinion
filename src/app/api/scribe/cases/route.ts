import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import {
  listFacultyCases,
  upsertScribeCase,
} from "@/lib/scribe/server";
import { ScribeCaseAuthored } from "@/lib/scribe/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/scribe/cases
 * Faculty-only. Returns the flat list of Scribe cases (full shape, since
 * faculty can see authored content).
 */
export async function GET() {
  await requireSession("faculty");
  const cases = await listFacultyCases();
  return NextResponse.json({ cases });
}

/**
 * POST /api/scribe/cases
 * Faculty-only. Upsert a case by slug (idempotent), validates the full
 * ScribeCaseAuthored schema.
 */
export async function POST(req: Request) {
  const session = await requireSession("faculty");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = ScribeCaseAuthored.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }

  const row = await upsertScribeCase(parsed.data, {
    author: parsed.data.author || session.uid,
  });
  return NextResponse.json({ case: row }, { status: 201 });
}
