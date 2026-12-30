import { createHmac } from "node:crypto";

/**
 * Stable per-user research ID (AIS-83 Phase 2).
 *
 * Format: `R-` + first 5 chars of Crockford base32(HMAC-SHA256(userId, salt)).
 *
 * Properties the acceptance criteria require:
 * - Deterministic: same userId + same salt => same research ID across exports.
 * - Opaque: no name/email/userId derivation, and not reversible without the salt.
 * - Non-colliding enough for one study: 5 chars of Crockford base32 = 32^5 ≈
 *   33.5M values; the birthday bound for 1% collision is ~1.3k users, which
 *   is well above any realistic single-course cohort.
 *
 * The salt is a server-only secret (`RESEARCH_ID_SALT`). If it ever rotates,
 * historical research IDs change — do not rotate it without planning for a
 * re-identification pass.
 */

const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export class ResearchIdSaltMissingError extends Error {
  constructor() {
    super(
      "RESEARCH_ID_SALT env var is required for research exports. " +
        "Set it to a random 32+ char string in the environment before exporting.",
    );
    this.name = "ResearchIdSaltMissingError";
  }
}

/**
 * Encode a Buffer to Crockford base32 (no padding, no separators).
 * Node's built-in `toString("base32")` doesn't exist, so we implement it
 * from the primitive 5-bit chunking.
 */
function encodeCrockfordBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      const idx = (value >> bits) & 0x1f;
      out += CROCKFORD_ALPHABET[idx];
    }
  }
  if (bits > 0) {
    const idx = (value << (5 - bits)) & 0x1f;
    out += CROCKFORD_ALPHABET[idx];
  }
  return out;
}

export function researchId(userId: string, salt: string): string {
  if (!salt) throw new ResearchIdSaltMissingError();
  const mac = createHmac("sha256", salt).update(userId).digest();
  const encoded = encodeCrockfordBase32(mac);
  return `R-${encoded.slice(0, 5)}`;
}

/**
 * Read the salt from env at export time. Throws ResearchIdSaltMissingError
 * if unset so callers can surface the "contact your admin" message rather
 * than silently emitting all-same IDs.
 */
export function requireResearchIdSalt(
  env: Record<string, string | undefined> = process.env as Record<string, string | undefined>,
): string {
  const salt = env.RESEARCH_ID_SALT;
  if (!salt) throw new ResearchIdSaltMissingError();
  return salt;
}
