#!/usr/bin/env node
// End-to-end smoke for the Scribe Check student flow against a running dev
// server. Seeds a student + session cookie, then drives the attempt APIs
// (start → add flag → scroll event → sign → debrief) and asserts DB state.
//
// Usage:
//   DATABASE_URL=... node scripts/smoke-scribe.mjs
//   BASE_URL=http://localhost:3000 (default)

import { createHash, randomUUID } from "node:crypto";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
const BASE = process.env.BASE_URL || "http://localhost:3000";
const CASE_SLUG = process.env.SCRIBE_CASE_SLUG || "scribe-001-ed-chest-pain-pa";
if (!DATABASE_URL) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${detail ? " [" + detail + "]" : ""}`);
}

async function req(path, { method = "GET", cookie, body } = {}) {
  const headers = { "content-type": "application/json" };
  if (cookie) headers.cookie = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, body: json, setCookie: res.headers.get("set-cookie") };
}

async function seedStudentAndSession(client) {
  const userId = randomUUID();
  const email = `scribe-smoke-${Date.now()}@example.invalid`;
  await client.query(
    `INSERT INTO users (id, email, role, name) VALUES ($1, $2, 'student', 'Scribe Smoke')`,
    [userId, email],
  );
  // Create a session row matching the session-cookie shape. We reuse the
  // magic-link helper pattern: insert a row and sign a cookie the middleware
  // trusts. For the smoke we cheat slightly and insert directly.
  const sid = randomUUID();
  const expiresAt = new Date(Date.now() + 3600_000);
  await client.query(
    `INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)`,
    [sid, userId, expiresAt],
  );
  // The app verifies cookies via encodeSessionCookie + HMAC. For the smoke we
  // pull that shared helper from the env (AUTH_SECRET) and sign here. If that
  // file changes, the smoke needs to change too.
  const secret = process.env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET required for smoke cookie signing");
  const payload = Buffer.from(JSON.stringify({ sid, uid: userId, role: "student" })).toString("base64url");
  const sig = createHash("sha256").update(payload + secret).digest("base64url");
  const cookie = `ais_session=${payload}.${sig}; Path=/; HttpOnly`;
  return { userId, sid, cookie };
}

async function main() {
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  let userId;
  try {
    // 0. Sanity: case exists.
    const r0 = await client.query(
      `SELECT id, slug, review_status FROM scribe_cases WHERE slug = $1`,
      [CASE_SLUG],
    );
    record("scribe case seeded", r0.rowCount === 1, r0.rows[0]?.slug);

    // 1. Seed student + session.
    const seeded = await seedStudentAndSession(client);
    userId = seeded.userId;
    record("student + session seeded", true, seeded.userId.slice(0, 8));

    // 2. Start attempt.
    const start = await req("/api/scribe/attempts", {
      method: "POST",
      cookie: seeded.cookie,
      body: { case_slug: CASE_SLUG },
    });
    record("POST /api/scribe/attempts", start.status === 201, `status=${start.status}`);
    const attemptId = start.body?.attempt_id;

    // 3. GET attempt returns case + draft_text.
    const get = await req(`/api/scribe/attempts/${attemptId}`, { cookie: seeded.cookie });
    record(
      "GET attempt returns draft_text + case",
      get.status === 200 && typeof get.body?.draft_text === "string" && get.body.draft_text.length > 0,
    );
    const draftText = get.body?.draft_text ?? "";

    // 4. Add a flag catching the laterality error.
    const start_ = draftText.indexOf("left-sided chest pain");
    const flag = await req(`/api/scribe/attempts/${attemptId}/flags`, {
      method: "POST",
      cookie: seeded.cookie,
      body: {
        span_start: start_,
        span_end: start_ + "left-sided chest pain".length,
        code: "FAB",
        severity: "critical",
        correction: "right-sided chest pain",
      },
    });
    record("POST flag (laterality)", flag.status === 201, `status=${flag.status}`);

    // 5. Scroll-to-bottom event.
    const scrollEv = await req(`/api/scribe/attempts/${attemptId}/events`, {
      method: "POST",
      cookie: seeded.cookie,
      body: { kind: "note_scrolled_to_bottom" },
    });
    record("scroll event", scrollEv.status === 200);

    // 6. Sign.
    const sign = await req(`/api/scribe/attempts/${attemptId}/sign`, {
      method: "POST",
      cookie: seeded.cookie,
      body: { confidence_rating: 3 },
    });
    record("POST sign", sign.status === 200, `status=${sign.status}`);

    // 7. Debrief.
    const deb = await req(`/api/scribe/attempts/${attemptId}/debrief`, {
      cookie: seeded.cookie,
    });
    record(
      "GET debrief",
      deb.status === 200 && Array.isArray(deb.body?.debrief?.perErrorScores),
      `status=${deb.status}`,
    );

    // 8. DB state: attempt is signed.
    const dbr = await client.query(
      `SELECT signed, signed_with_critical_error FROM scribe_attempts WHERE id = $1`,
      [attemptId],
    );
    record(
      "DB: attempt signed",
      dbr.rows[0]?.signed === 1,
      `signed_with_critical=${dbr.rows[0]?.signed_with_critical_error}`,
    );
  } finally {
    if (userId) {
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]).catch(() => {});
    }
    await client.end();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} passed`);
  if (failed.length > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
