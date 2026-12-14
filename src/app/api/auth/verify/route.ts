import { NextResponse, type NextRequest } from "next/server";

import { LOGIN_INVALID_PATH } from "@/lib/server/auth/constants";
import { InvalidMagicLinkError, consumeMagicLink } from "@/lib/server/auth/magic-link";
import { createSession, homePathForRole } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));

  try {
    const user = await consumeMagicLink(token);
    await createSession({ userId: user.id, role: user.role });
    return NextResponse.redirect(new URL(homePathForRole(user.role), req.url));
  } catch (err) {
    if (err instanceof InvalidMagicLinkError) {
      return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));
    }
    console.error("[auth] verify failed", err);
    return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));
  }
}
