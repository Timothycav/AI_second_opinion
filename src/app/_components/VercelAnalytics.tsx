"use client";

import { Analytics as VercelAnalyticsScript } from "@vercel/analytics/next";

// Marketing/auth-landing surfaces that are safe to report to Vercel Analytics.
// Mirrors MARKETING_PREFIXES in Analytics.tsx — authenticated surfaces and
// URLs that may carry course codes, attempt IDs, or magic-link tokens are
// excluded so no identifiable path segments reach the vendor.
const MARKETING_PREFIXES = [
  "/for-faculty",
  "/for-students",
  "/learn",
  "/privacy",
  "/terms",
  "/login/sent",
];

function isMarketingUrl(raw: string): boolean {
  let pathname: string;
  try {
    pathname = new URL(raw, "https://placeholder.invalid").pathname;
  } catch {
    pathname = raw;
  }
  if (pathname === "/") return true;
  return MARKETING_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function VercelAnalytics() {
  return (
    <VercelAnalyticsScript
      beforeSend={(event) => (isMarketingUrl(event.url) ? event : null)}
    />
  );
}
