import { NextResponse, type NextRequest } from "next/server";

import { LOGIN_PATH } from "@/lib/server/auth/constants";
import { destroySession } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function logoutAndRedirect(req: NextRequest) {
  await destroySession();
  return NextResponse.redirect(new URL(LOGIN_PATH, req.url), { status: 303 });
}

export const POST = logoutAndRedirect;
// GET is only here so a user with a stale tab can hit /api/auth/logout in a
// browser and be signed out. Rate limiting isn't needed — the worst case is
// clearing an already-cleared cookie.
export const GET = logoutAndRedirect;
