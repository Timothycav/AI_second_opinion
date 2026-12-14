import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import {
  LOGIN_INVALID_PATH,
  POST_LOGIN_REDIRECT_COOKIE,
} from "@/lib/server/auth/constants";
import { InvalidMagicLinkError, consumeMagicLink } from "@/lib/server/auth/magic-link";
import { createSession, homePathForRole } from "@/lib/server/auth/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Only allow redirecting back to our own same-origin paths, and only a small
 * allow-list of flows (right now: course invites). Anything else — including
 * absolute URLs, protocol-relative URLs, and off-list paths — falls back to
 * the role home.
 */
function safePostLoginTarget(value: string | undefined): string | null {
  if (!value) return null;
  if (!value.startsWith("/")) return null;
  if (value.startsWith("//")) return null;
  if (value.startsWith("/join/")) return value;
  return null;
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token");
  if (!token) return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));

  try {
    const user = await consumeMagicLink(token);
    await createSession({ userId: user.id, role: user.role });

    const jar = await cookies();
    const pending = jar.get(POST_LOGIN_REDIRECT_COOKIE)?.value;
    const target = safePostLoginTarget(pending) ?? homePathForRole(user.role);
    if (pending) {
      jar.set(POST_LOGIN_REDIRECT_COOKIE, "", { path: "/", maxAge: 0 });
    }
    return NextResponse.redirect(new URL(target, req.url));
  } catch (err) {
    if (err instanceof InvalidMagicLinkError) {
      return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));
    }
    console.error("[auth] verify failed", err);
    return NextResponse.redirect(new URL(LOGIN_INVALID_PATH, req.url));
  }
}
