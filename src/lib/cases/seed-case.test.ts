import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import path from "node:path";

import { CaseSchema } from "./schema";
import { TAXONOMY_ENTRIES } from "@config/taxonomy";

/**
 * Guard that `scripts/seed-case.mjs` always defines one well-formed case per
 * taxonomy code. Catches drift between the authored seed data, the Zod
 * schema, and the taxonomy enum in a single place.
 */
describe("scripts/seed-case.mjs", () => {
  it("defines exactly one well-formed case per taxonomy code", () => {
    const repoRoot = path.resolve(__dirname, "../../..");
    const extract = spawnSync(
      "node",
      [
        "--input-type=module",
        "-e",
        `
        import { readFileSync } from "node:fs";
        const src = readFileSync("scripts/seed-case.mjs", "utf8");
        const stub = src
          .replace(/^import pg from .+$/m, "")
          .replace(/const pool[\\s\\S]*$/m, "process.stdout.write(JSON.stringify(seedCases));");
        const dataUrl = "data:text/javascript;base64," + Buffer.from(stub).toString("base64");
        await import(dataUrl);
        `,
      ],
      {
        encoding: "utf8",
        cwd: repoRoot,
        env: { ...process.env, DATABASE_URL: "postgres://stub" },
      },
    );
    expect(extract.status, extract.stderr).toBe(0);
    const seeds: unknown = JSON.parse(extract.stdout);
    expect(Array.isArray(seeds)).toBe(true);
    const seedArr = seeds as Array<Record<string, unknown>>;
    expect(seedArr).toHaveLength(TAXONOMY_ENTRIES.length);

    for (const seed of seedArr) {
      // The seed script uses `slug` (DB column); the authored JSON schema uses
      // `id`. Map so the Zod schema can validate the authored shape.
      const authored = { ...seed, id: seed.slug };
      delete authored.slug;
      const parsed = CaseSchema.safeParse(authored);
      if (!parsed.success) {
        throw new Error(
          `seed ${String(seed.slug)} failed validation: ${JSON.stringify(parsed.error.issues)}`,
        );
      }
    }

    const seenCodes = new Set(seedArr.map((s) => s.error_type));
    const expected = new Set(TAXONOMY_ENTRIES.map((e) => e.code));
    expect(seenCodes).toEqual(expected);
  });
});
