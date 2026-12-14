import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";

/**
 * Pre-launch PII + secret audit (AIS-11 acceptance criterion).
 *
 *   "No API keys or student names appear in browser network traffic or LLM
 *    requests."
 *
 * We can't easily assert this at runtime without spinning up a browser, so we
 * enforce it structurally with repo-level checks that will fail CI if anyone
 * regresses the guardrails:
 *
 *   1. The Anthropic SDK is only imported from the single server-only
 *      wrapper. Client bundles can never get the SDK (and therefore never the
 *      API key).
 *   2. The `ANTHROPIC_API_KEY` string only appears in the env schema and the
 *      wrapper. Nothing else is allowed to read it.
 *   3. Files marked `"use client"` cannot import any `@/lib/server/*` module,
 *      which closes the back-door of pulling server code into a client bundle.
 *   4. The two live LLM call-site modules (chat + justification) do not
 *      reference any student-identity fields. Identity in those modules is
 *      only ever the opaque `attempt_id` / `attempt.id`.
 *
 * These checks are deliberately coarse: they catch the obvious regressions
 * (`import Anthropic ...` in a page, `user.email` threaded into a prompt
 * builder) without trying to prove full non-leakage of PII through the model,
 * which is what the adversarial suite + QA pass covers.
 */

const REPO_ROOT = resolve(process.cwd());
const SRC_ROOT = resolve(REPO_ROOT, "src");

const ANTHROPIC_SDK_ALLOWED: ReadonlySet<string> = new Set([
  "src/lib/server/anthropic.ts",
]);

const ANTHROPIC_KEY_ALLOWED: ReadonlySet<string> = new Set([
  "src/env.ts",
  "src/lib/server/anthropic.ts",
]);

const LLM_CALL_SITE_FILES: readonly string[] = [
  "src/lib/chat/service.ts",
  "src/lib/chat/guardrails.ts",
  "src/lib/attempts/justification.ts",
];

/**
 * Identity fields that correspond to a human user and must NEVER flow into an
 * LLM payload. `attempt_id`, `attempt.id`, `case_title`, etc. are fine — they
 * are opaque to the model and already appear in the prompts.
 */
const FORBIDDEN_IDENTITY_TOKENS: readonly string[] = [
  "email",
  "displayName",
  "fullName",
  "firstName",
  "lastName",
  "studentName",
  "userName",
];

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = resolve(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      if (entry === "node_modules" || entry === ".next") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(entry) && !/\.test\.(ts|tsx)$/.test(entry)) {
      // Tests are allowed to mention the secrets and SDK; production surfaces
      // are what we actually ship to the browser.
      out.push(full);
    }
  }
  return out;
}

function repoPath(abs: string): string {
  return relative(REPO_ROOT, abs).replace(/\\/g, "/");
}

function read(relPath: string): string {
  return readFileSync(resolve(REPO_ROOT, relPath), "utf8");
}

function stripComments(source: string): string {
  let out = source.replace(/\/\*[\s\S]*?\*\//g, "");
  out = out.replace(/(^|[^:])\/\/[^\n]*/g, "$1");
  return out;
}

describe("Anthropic SDK is only imported from the server-only wrapper", () => {
  it("rejects any other importer", () => {
    const offenders: string[] = [];
    for (const abs of walk(SRC_ROOT)) {
      const rel = repoPath(abs);
      if (ANTHROPIC_SDK_ALLOWED.has(rel)) continue;
      const body = readFileSync(abs, "utf8");
      if (/@anthropic-ai\/sdk/.test(body)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("ANTHROPIC_API_KEY is only referenced in the env schema and server wrapper", () => {
  it("rejects any other reader", () => {
    const offenders: string[] = [];
    for (const abs of walk(SRC_ROOT)) {
      const rel = repoPath(abs);
      if (ANTHROPIC_KEY_ALLOWED.has(rel)) continue;
      const code = stripComments(readFileSync(abs, "utf8"));
      if (/ANTHROPIC_API_KEY/.test(code)) {
        offenders.push(rel);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("client components do not import server-only modules", () => {
  it("rejects '@/lib/server/*' imports in files that declare \"use client\"", () => {
    const offenders: Array<{ file: string; importLine: string }> = [];
    for (const abs of walk(SRC_ROOT)) {
      const body = readFileSync(abs, "utf8");
      // Only check files that opt into the client bundle.
      if (!/^\s*["']use client["'];?/m.test(body)) continue;
      const serverImport = body.match(
        /^\s*import[^;]*from\s+["']@\/lib\/server\/[^"']+["'];?/m,
      );
      if (serverImport) {
        offenders.push({ file: repoPath(abs), importLine: serverImport[0].trim() });
      }
      // Belt-and-suspenders: client components must not read any process.env
      // secret either. `NEXT_PUBLIC_*` is fine but we don't use any today.
      const envRead = body.match(/\benv\.(ANTHROPIC_API_KEY|AUTH_SECRET|RESEND_API_KEY)\b/);
      if (envRead) {
        offenders.push({ file: repoPath(abs), importLine: envRead[0] });
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("LLM call-site modules do not reference student-identity fields", () => {
  for (const relPath of LLM_CALL_SITE_FILES) {
    it(`${relPath} contains no forbidden identity token`, () => {
      const code = stripComments(read(relPath));
      const hits: Array<{ token: string; sample: string }> = [];
      for (const token of FORBIDDEN_IDENTITY_TOKENS) {
        // Match `.email`, `email:`, `["email"]`, or `email,` in an argument
        // list — but NOT inside a bare string literal.
        const dotRead = new RegExp(`\\.${token}\\b`);
        const bracketRead = new RegExp(`\\[["']${token}["']\\]`);
        const objLiteral = new RegExp(`(?:^|[\\{,\\s(])${token}\\s*[:,)]`, "m");
        if (dotRead.test(code) || bracketRead.test(code) || objLiteral.test(code)) {
          hits.push({ token, sample: relPath });
        }
      }
      expect(hits).toEqual([]);
    });
  }
});
