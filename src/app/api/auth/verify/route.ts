import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import {
  LOGIN_INVALID_PATH,
  POST_LOGIN_REDIRECT_COOKIE,
} from "@/lib/server/auth/constants";
import { InvalidMagicLinkError, consumeMagicLink } from "@/lib/server/auth/magic-link";
import {
  homePathForRole,
  insertSessionRow,
  writeSessionCookie,
} from "@/lib/server/auth/session";
import {
  UTM_ATTRIBUTION_COOKIE,
  parseUtmCookieValue,
  utmAttributionToRow,
} from "@/lib/server/analytics/utm";
import { env } from "@/env";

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
    const jar = await cookies();
    const utmRaw = jar.get(UTM_ATTRIBUTION_COOKIE)?.value;
    const utm = utmAttributionToRow(parseUtmCookieValue(utmRaw));

    // Dev/smoke only: force a throw AFTER the token consume to prove the
    // outer transaction rolls back and the token stays re-usable. Hard-gated
    // on NODE_ENV so the flag is inert in production.
    const testHooks =
      env.NODE_ENV !== "production" &&
      req.nextUrl.searchParams.get("_test_throw_after_consume") === "1"
        ? { throwAfterConsume: true }
        : undefined;

    // If the user is landing via a faculty-issued course invite, provision
    // them as a student even if their email is .edu — otherwise AIS-56's
    // .edu-default-to-faculty rule would bounce them off /join with a
    // "wrong account" screen. Ignored for existing users.
    const pending = jar.get(POST_LOGIN_REDIRECT_COOKIE)?.value;
    const safeTarget = safePostLoginTarget(pending);
    const roleOverride = safeTarget?.startsWith("/join/") ? "student" : undefined;

    const { user, extra: session } = await consumeMagicLink(token, utm, {
      afterLoad: (tx, user) => insertSessionRow(tx, { userId: user.id }),
      roleOverride,
      _testHooks: testHooks,
    });
    await writeSessionCookie(session, {
      userId: user.id,
      role: user.role,
      isResearcher: !!user.isResearcher,
    });

    const target = safeTarget ?? homePathForRole(user.role);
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
