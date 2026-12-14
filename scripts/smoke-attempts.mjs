#!/usr/bin/env node
// End-to-end smoke for the AIS-6 student attempt flow against a running dev
// server. Seeds a student + magic-link token, follows the magic link to get a
// session cookie, then drives the attempt APIs and asserts DB state.
//
// Usage:
//   DATABASE_URL=... node scripts/smoke-attempts.mjs
//   BASE_URL=http://localhost:3000 (default)

import { createHash, randomBytes, randomUUID } from "node:crypto";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
const BASE = process.env.BASE_URL || "http://localhost:3000";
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
    redirect: "manual",
    body: body ? JSON.stringify(body) : undefined,
  });
  return res;
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const client = await pool.connect();

try {
  const studentEmail = `smoke-attempt-${randomUUID()}@test.local`;
  const raw = randomBytes(32).toString("base64url");
  const hash = createHash("sha256").update(raw).digest("hex");
  await client.query(
    "INSERT INTO verification_tokens(token_hash, email, expires_at) VALUES ($1, $2, $3)",
    [hash, studentEmail, new Date(Date.now() + 15 * 60 * 1000)],
  );

  async function cleanup() {
    const u = await client.query("SELECT id FROM users WHERE email=$1", [studentEmail]);
    const uid = u.rows[0]?.id;
    if (uid) {
      await client.query("DELETE FROM attempt_events WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id=$1)", [uid]);
      await client.query("DELETE FROM attempts WHERE user_id=$1", [uid]);
      await client.query("DELETE FROM sessions WHERE user_id=$1", [uid]);
    }
    await client.query("DELETE FROM verification_tokens WHERE email=$1", [studentEmail]);
    await client.query("DELETE FROM users WHERE email=$1", [studentEmail]);
  }

  try {
    // Consume magic link → get session cookie.
    const verify = await req(`/api/auth/verify?token=${encodeURIComponent(raw)}`);
    const setCookie = verify.headers.get("set-cookie") || "";
    const cookie = (setCookie.match(/ais_session=[^;]+/) || [""])[0];
    record("magic link verify", verify.status === 307 && !!cookie, `${verify.status} cookie=${!!cookie}`);

    // Start attempt
    const start = await req("/api/attempts", {
      method: "POST",
      cookie,
      body: { case_id: "case-001" },
    });
    const startBody = await start.json();
    const attemptId = startBody.attempt_id;
    record("start attempt", start.status === 201 && !!attemptId, `${start.status} id=${attemptId}`);

    // Resume (second start returns same attempt, 200)
    const resume = await req("/api/attempts", {
      method: "POST",
      cookie,
      body: { case_id: "case-001" },
    });
    const resumeBody = await resume.json();
    record(
      "resume attempt returns same id",
      resume.status === 200 && resumeBody.attempt_id === attemptId && resumeBody.resumed === true,
      `${resume.status} id=${resumeBody.attempt_id} resumed=${resumeBody.resumed}`,
    );

    // Log a reveal event
    const reveal = await req(`/api/attempts/${attemptId}/events`, {
      method: "POST",
      cookie,
      body: { kind: "reveal_hidden", payload: { label: "Repeat troponin at 3h" } },
    });
    record("reveal event", reveal.status === 201, `${reveal.status}`);

    // Log open reference
    const openRef = await req(`/api/attempts/${attemptId}/events`, {
      method: "POST",
      cookie,
      body: { kind: "open_reference" },
    });
    record("open reference event", openRef.status === 201, `${openRef.status}`);

    // Reject with too-short justification → 400
    const shortSubmit = await req(`/api/attempts/${attemptId}/decision`, {
      method: "POST",
      cookie,
      body: { decision: "reject", justification: "too short" },
    });
    record("reject short justification 400", shortSubmit.status === 400, `${shortSubmit.status}`);

    // Reject with valid justification → 200
    const longJust = Array.from({ length: 60 }, (_, i) => `token${i}`).join(" ");
    const submit = await req(`/api/attempts/${attemptId}/decision`, {
      method: "POST",
      cookie,
      body: { decision: "reject", justification: longJust },
    });
    const submitBody = await submit.json();
    record("submit decision", submit.status === 200 && !!submitBody.submitted_at, `${submit.status}`);

    // Second submit → 409
    const resubmit = await req(`/api/attempts/${attemptId}/decision`, {
      method: "POST",
      cookie,
      body: { decision: "reject", justification: longJust },
    });
    record("resubmit 409", resubmit.status === 409, `${resubmit.status}`);

    // Cross-user access: attempt owned by a different user is 404
    const otherUser = await client.query(
      "INSERT INTO users(email, role) VALUES($1, 'student') RETURNING id",
      [`smoke-other-${randomUUID()}@test.local`],
    );
    const otherId = otherUser.rows[0].id;
    const otherAttempt = await client.query(
      "INSERT INTO attempts(user_id, case_id) VALUES ($1, (SELECT id FROM cases WHERE slug='case-001')) RETURNING id",
      [otherId],
    );
    const otherAttemptId = otherAttempt.rows[0].id;
    const cross = await req(`/api/attempts/${otherAttemptId}/events`, {
      method: "POST",
      cookie,
      body: { kind: "reveal_hidden" },
    });
    record("cross-user event 404", cross.status === 404, `${cross.status}`);

    // Cleanup other user
    await client.query("DELETE FROM attempts WHERE id=$1", [otherAttemptId]);
    await client.query("DELETE FROM users WHERE id=$1", [otherId]);

    // Verify DB: event log has at least reveal + open_reference + decision_submitted
    const events = await client.query(
      "SELECT kind FROM attempt_events WHERE attempt_id=$1 ORDER BY occurred_at",
      [attemptId],
    );
    const kinds = events.rows.map((r) => r.kind);
    record(
      "events logged",
      kinds.includes("reveal_hidden") &&
        kinds.includes("open_reference") &&
        kinds.includes("decision_submitted"),
      JSON.stringify(kinds),
    );
  } finally {
    await cleanup();
  }
} finally {
  client.release();
  await pool.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
