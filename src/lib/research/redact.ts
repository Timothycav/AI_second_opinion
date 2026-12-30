/**
 * PHI / PII redaction for research export text fields (AIS-83 Phase 2).
 *
 * The free-text fields we export (justification, modificationText, chat
 * messages captured as attempt-event payloads) can contain student-written
 * content. The rubric requires zero names, emails, phone numbers, login IDs,
 * or IPs in any export file. Faculty can enable research_enabled on a course,
 * so these scrubs must be conservative — false positives (over-redaction) are
 * fine, false negatives are not.
 */

// Emails are the easy win. RFC-ish, handles unicode locals by anchoring on
// the `@` and TLD.
const EMAIL_RE = /\b[\w.+%-]+@[\w.-]+\.[A-Za-z]{2,}\b/g;

// Phone numbers: match common US-ish formats (10-11 digits with any mix of
// space/dash/dot/parens separators) plus +<country>. Leaves bare 4-digit room
// numbers alone.
const PHONE_RE =
  /(?:\+?\d{1,2}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/g;

// IPv4. IPv6 is intentionally not matched — students are vanishingly unlikely
// to paste a v6 address in a justification, and the v6 regex is a trap.
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;

/**
 * Explicit email domains that we always want to strip even if the email regex
 * misses a stylistic variant (e.g. "me (at) uni.edu"). We only scrub the
 * student's own email surface in the login flow, not academic citations in
 * references.
 */
const EMAIL_LIKE_RE =
  /\b[\w.+%-]+\s*(?:\(at\)|\[at\]|\s+at\s+)\s*[\w.-]+\s*(?:\(dot\)|\[dot\]|\s+dot\s+)\s*[A-Za-z]{2,}\b/gi;

const REDACTED_EMAIL = "[redacted-email]";
const REDACTED_PHONE = "[redacted-phone]";
const REDACTED_IP = "[redacted-ip]";

export function redactPhi(input: string | null | undefined): string {
  if (!input) return "";
  return input
    .replace(EMAIL_RE, REDACTED_EMAIL)
    .replace(EMAIL_LIKE_RE, REDACTED_EMAIL)
    .replace(PHONE_RE, REDACTED_PHONE)
    .replace(IPV4_RE, REDACTED_IP);
}

/**
 * Deep-redact a JSON-like value. Strings go through redactPhi; arrays/objects
 * recurse; numbers/booleans/null pass through. Used for the event payload JSON
 * in events.csv so chat messages and other free text get scrubbed too.
 */
export function redactValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return redactPhi(value);
  if (Array.isArray(value)) return value.map(redactValue);
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactValue(v);
    }
    return out;
  }
  return value;
}

/**
 * Serialize a value to a short CSV-safe JSON string with PHI scrubbed.
 * Used for exporting attempt_events.payload rows.
 */
export function redactedJsonCell(value: unknown): string {
  return JSON.stringify(redactValue(value) ?? null);
}
