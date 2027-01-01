import { NextResponse } from "next/server";

import { requireSession } from "@/lib/server/auth/session";
import { db } from "@/db/client";
import { scribeCases } from "@/db/schema";
import { eq } from "drizzle-orm";

import {
  loadScribeCaseByIdOrSlug,
  toStudentProjection,
  upsertScribeCase,
} from "@/lib/scribe/server";
import { ScribeCaseAuthored } from "@/lib/scribe/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/scribe/cases/:id
 *
 * Both roles. Faculty gets the full authored shape; students get the
 * student-view projection (no gold_note, no planted_errors).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession();
  const { id } = await params;
  const c = await loadScribeCaseByIdOrSlug(id);
  if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });

  if (session.role === "faculty") {
    return NextResponse.json({ case: c });
  }
  // Students can only view published cases.
  if (c.reviewStatus !== "published") {
    return NextResponse.json({ error: "not found" }, { status: 404 });
  }
  return NextResponse.json({ case: toStudentProjection(c) });
}

/**
 * PATCH /api/scribe/cases/:id
 * Faculty-only. Updates are modeled as an upsert on slug.
 */
export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await requireSession("faculty");
  const { id } = await params;

  const existing = await loadScribeCaseByIdOrSlug(id);
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });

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
  if (parsed.data.slug !== existing.slug) {
    return NextResponse.json({ error: "slug mismatch" }, { status: 400 });
  }
  const row = await upsertScribeCase(parsed.data, {
    author: parsed.data.author || session.uid,
  });
  return NextResponse.json({ case: row });
}

/**
 * DELETE /api/scribe/cases/:id
 * Faculty-only. Only draft cases can be deleted to protect attempt history.
 */
export async function DELETE(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  await requireSession("faculty");
  const { id } = await params;
  const existing = await loadScribeCaseByIdOrSlug(id);
  if (!existing) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (existing.reviewStatus !== "draft") {
    return NextResponse.json(
      { error: "only draft cases can be deleted" },
      { status: 409 },
    );
  }
  await db().delete(scribeCases).where(eq(scribeCases.id, existing.id));
  return NextResponse.json({ ok: true });
}
