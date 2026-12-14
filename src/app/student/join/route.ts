import { NextResponse, type NextRequest } from "next/server";

import { normalizeJoinCode } from "@/lib/courses/join-code";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Thin GET handler that normalizes a join-code form submission from the
 * student home and bounces it to the real /join/[code] page where the
 * enrollment logic lives.
 */
export async function GET(req: NextRequest) {
  const raw = req.nextUrl.searchParams.get("code") ?? "";
  const code = normalizeJoinCode(raw);
  if (!code) {
    return NextResponse.redirect(new URL("/student", req.url));
  }
  return NextResponse.redirect(new URL(`/join/${code}`, req.url));
}
