/**
 * Thin wrapper that re-exports `redactPhi` under the Scribe namespace so
 * judge.ts / debrief.ts callers don't reach across into the research module.
 * Same regex library; one PII-scrub surface for the whole app.
 */
import { redactPhi, redactValue } from "@/lib/research/redact";

export { redactPhi, redactValue };

/**
 * Redact every string value inside a plain object, returning a new object.
 * Used before sending a payload to the LLM so we have one assertion point
 * in tests: "anything that went to Anthropic passed through scribeRedact()".
 */
export function scribeRedact<T extends Record<string, unknown>>(obj: T): T {
  const out = {} as Record<string, unknown>;
  for (const [k, v] of Object.entries(obj)) {
    out[k] = redactValue(v);
  }
  return out as T;
}
