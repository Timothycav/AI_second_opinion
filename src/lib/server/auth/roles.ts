import "server-only";

import type { UserRole } from "@/db/schema";

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/**
 * Reads `process.env.FACULTY_EMAILS` directly (not the cached `env` object)
 * so operators can rotate the allowlist without restarting the process in
 * dev, and so tests can set it per-case.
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

export function roleForEmail(email: string): UserRole {
  return facultyAllowlist().has(normalizeEmail(email)) ? "faculty" : "student";
}
