import "server-only";

import type { UserRole } from "@/db/schema";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Reads `process.env.FACULTY_EMAILS` directly (not the cached `env` object)
 * so operators can rotate the allowlist without restarting the process in
 * dev, and so tests can set it per-case. During the pilot (AIS-56) this
 * allowlist is only needed for non-.edu faculty overrides (e.g. an operator
 * on a gmail address) — any .edu email gets `faculty` by default.
 */
export function facultyAllowlist(): Set<string> {
  const raw = process.env.FACULTY_EMAILS ?? "";
  return new Set(
    raw
      .split(",")
      .map((entry) => normalizeEmail(entry))
      .filter((entry) => entry.length > 0),
  );
}

export function isEduEmail(email: string): boolean {
  return normalizeEmail(email).endsWith(".edu");
}

export function roleForEmail(email: string): UserRole {
  const n = normalizeEmail(email);
  if (facultyAllowlist().has(n)) return "faculty";
  if (isEduEmail(n)) return "faculty";
  return "student";
}
