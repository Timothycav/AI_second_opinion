import "server-only";

import Anthropic from "@anthropic-ai/sdk";

import { env } from "@/env";

let _client: Anthropic | null = null;

/**
 * Lazy singleton. Server-only. The browser bundle must never touch this file —
 * `server-only` makes that a build-time failure.
 */
export function anthropic(): Anthropic {
  if (_client) return _client;
  if (!env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set. Add it to .env.local.");
  }
  _client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return _client;
}
