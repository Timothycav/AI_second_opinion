import { NextResponse, type NextRequest } from "next/server";

import {
  UTM_ATTRIBUTION_COOKIE,
  UTM_COOKIE_MAX_AGE_SECONDS,
  UTM_KEYS,
  serializeUtmCookieValue,
} from "@/lib/server/analytics/utm";

// Explicit matcher: skip Next.js internals, API routes (they read the cookie
// server-side, not the URL), and static assets. We only want to run on public
// HTML page loads where UTM params actually show up.
export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};

export function middleware(req: NextRequest) {
  const { searchParams } = req.nextUrl;

  const parsed: Record<string, string> = {};
  for (const key of UTM_KEYS) {
    const raw = searchParams.get(key);
    if (!raw) continue;
    const trimmed = raw.trim();
    if (!trimmed) continue;
    // eslint-disable-next-line no-control-regex -- drop control chars.
    const cleaned = trimmed.replace(/[\x00-\x1F\x7F]/g, "").slice(0, 200);
    if (cleaned) parsed[key] = cleaned;
  }

  const res = NextResponse.next();
  if (Object.keys(parsed).length > 0) {
    res.cookies.set(UTM_ATTRIBUTION_COOKIE, serializeUtmCookieValue(parsed), {
      path: "/",
      httpOnly: false,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: UTM_COOKIE_MAX_AGE_SECONDS,
    });
  }
  return res;
}
