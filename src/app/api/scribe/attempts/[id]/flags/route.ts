import { NextResponse } from "next/server";
import { z } from "zod";

import { requireSession } from "@/lib/server/auth/session";
import { addFlag, removeFlag } from "@/lib/scribe/server";
import { SCRIBE_SEVERITIES, SCRIBE_TAXONOMY_CODES } from "@/lib/scribe/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const AddFlagBody = z.object({
  span_start: z.number().int().nonnegative(),
  span_end: z.number().int().nonnegative(),
  insertion_anchor: z.number().int().nullable().optional(),
  code: z.enum(SCRIBE_TAXONOMY_CODES),
  subtype: z.string().max(120).nullable().optional(),
  severity: z.enum(SCRIBE_SEVERITIES),
  correction: z.string().max(2000),
  evidence_line: z.number().int().positive().nullable().optional(),
});

/**
 * POST /api/scribe/attempts/:id/flags
 * Student-only, pre-sign. Add a flag span or insertion marker.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const parsed = AddFlagBody.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "validation failed", issues: parsed.error.issues },
      { status: 400 },
    );
  }
  if (parsed.data.span_end < parsed.data.span_start) {
    return NextResponse.json({ error: "span_end < span_start" }, { status: 400 });
  }

  try {
    const r = await addFlag({
      attemptId: id,
      userId: session.uid,
      spanStart: parsed.data.span_start,
      spanEnd: parsed.data.span_end,
      insertionAnchor: parsed.data.insertion_anchor ?? null,
      code: parsed.data.code,
      subtype: parsed.data.subtype ?? null,
      severity: parsed.data.severity,
      correction: parsed.data.correction,
      evidenceLine: parsed.data.evidence_line ?? null,
    });
    return NextResponse.json({ flag_id: r.flagId }, { status: 201 });
  } catch (err) {
    const e = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: e.message ?? "error" },
      { status: e.statusCode ?? 500 },
    );
  }
}

/**
 * DELETE /api/scribe/attempts/:id/flags?flag_id=...
 * Student-only, pre-sign.
 */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("student");
  const { id } = await params;
  const url = new URL(req.url);
  const flagId = url.searchParams.get("flag_id");
  if (!flagId) {
    return NextResponse.json({ error: "flag_id required" }, { status: 400 });
  }
  try {
    await removeFlag({ flagId, attemptId: id, userId: session.uid });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const e = err as { statusCode?: number; message?: string };
    return NextResponse.json(
      { error: e.message ?? "error" },
      { status: e.statusCode ?? 500 },
    );
  }
}
