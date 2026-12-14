/**
 * Short, human-shareable course join codes.
 *
 * Alphabet excludes 0/O/1/I/L to cut transcription errors on paper and
 * whiteboards. 6 chars * 32 symbols ≈ 1.07B codes — plenty for an MVP
 * without making the code unreadable.
 */

import { randomInt } from "node:crypto";

const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 6;

export function generateJoinCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += ALPHABET[randomInt(0, ALPHABET.length)];
  }
  return out;
}

export function normalizeJoinCode(input: string): string {
  return input
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .replace(/[OIL]/g, (ch) => (ch === "O" ? "0" : "1"));
}

export function isValidJoinCode(code: string): boolean {
  if (code.length !== CODE_LENGTH) return false;
  for (const ch of code) if (!ALPHABET.includes(ch)) return false;
  return true;
}
