"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import posthog from "posthog-js";

const POSTHOG_KEY = process.env.NEXT_PUBLIC_POSTHOG_KEY;
const POSTHOG_HOST = process.env.NEXT_PUBLIC_POSTHOG_HOST ?? "https://us.i.posthog.com";

// Paths where PostHog may fire a pageview. Authenticated surfaces
// (/faculty, /student) and auth-handling surfaces that may carry tokens or
// course codes in the URL (/login, /join) are excluded so no identifiable
// params ever reach the analytics vendor. `/login/sent` is intentionally
// included — it is the post-submit landing with no query params, and it
// is the primary funnel conversion (magic-link requested) now that the
// waitlist is retired (AIS-56).
const MARKETING_PREFIXES = [
  "/for-faculty",
  "/for-students",
  "/learn",
  "/privacy",
  "/terms",
  "/login/sent",
];

function isMarketingPath(path: string | null): boolean {
  if (!path) return false;
  if (path === "/") return true;
  return MARKETING_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

const PII_KEY_PATTERN = /(email|name|token|code|phone|user|student)/i;
const PII_PROPERTY_KEYS = new Set([
  "$current_url",
  "$pathname",
  "$referrer",
  "$referring_domain",
  "$initial_current_url",
  "$initial_referrer",
  "$initial_referring_domain",
]);

function stripPiiQuery(raw: string): string {
  try {
    const url = new URL(raw, "https://placeholder.invalid");
    const toDelete: string[] = [];
    url.searchParams.forEach((_, key) => {
      if (PII_KEY_PATTERN.test(key)) toDelete.push(key);
    });
    if (toDelete.length === 0) return raw;
    for (const key of toDelete) url.searchParams.delete(key);
    const isAbsolute = /^https?:\/\//i.test(raw);
    return isAbsolute ? url.toString() : `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return raw;
  }
}

function sanitizeProperties(properties: Record<string, unknown>): Record<string, unknown> {
  for (const key of Object.keys(properties)) {
    const value = properties[key];
    if (typeof value === "string" && PII_PROPERTY_KEYS.has(key)) {
      properties[key] = stripPiiQuery(value);
    }
  }
  return properties;
}

let initialized = false;

export function Analytics() {
  const pathname = usePathname();

  useEffect(() => {
    if (!POSTHOG_KEY) return;
    if (!isMarketingPath(pathname)) return;
    if (!initialized) {
      posthog.init(POSTHOG_KEY, {
        api_host: POSTHOG_HOST,
        person_profiles: "identified_only",
        capture_pageview: false,
        capture_pageleave: false,
        autocapture: false,
        disable_session_recording: true,
        persistence: "memory",
        sanitize_properties: sanitizeProperties,
      });
      initialized = true;
    }
    // Read query string from window so we don't force-dynamic the whole app
    // (useSearchParams() would opt /learn/[slug] out of static rendering).
    const search = typeof window === "undefined" ? "" : window.location.search;
    const url = search ? `${pathname}${search}` : pathname;
    posthog.capture("$pageview", { $current_url: url });
  }, [pathname]);

  return null;
}
