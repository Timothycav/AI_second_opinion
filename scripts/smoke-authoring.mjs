// Smoke test for the faculty case authoring API (AIS-5).
// Seeds a faculty user + session directly in Postgres, mints a signed
// session cookie with the app's AUTH_SECRET, then drives the real routes.

import { createHmac, randomUUID } from "node:crypto";
import pg from "pg";

const DATABASE_URL = process.env.DATABASE_URL;
const AUTH_SECRET = process.env.AUTH_SECRET;
const BASE = process.env.BASE_URL || "http://localhost:3000";
if (!DATABASE_URL || !AUTH_SECRET) {
  console.error("DATABASE_URL and AUTH_SECRET required");
  process.exit(1);
}

function encodeSessionCookie(session) {
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const sig = createHmac("sha256", AUTH_SECRET).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${detail ? " [" + detail + "]" : ""}`);
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const client = await pool.connect();

const facultyEmail = `smoke-authoring-${randomUUID()}@test.local`;
const caseSlug = `smoke-authoring-${randomUUID().slice(0, 8)}`;
let userId = null;
let sessionId = null;

async function cleanup() {
  await client.query("DELETE FROM cases WHERE slug = $1", [caseSlug]);
  if (sessionId) await client.query("DELETE FROM sessions WHERE id = $1", [sessionId]);
  if (userId) await client.query("DELETE FROM users WHERE id = $1", [userId]);
}

async function doFetch(path, { method = "GET", body, cookie } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.cookie = cookie;
  return fetch(BASE + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
}

try {
  // --- 1. Seed a faculty user + an un-revoked session row ---
  const userRow = await client.query(
    "INSERT INTO users(email, role) VALUES ($1, 'faculty') RETURNING id",
    [facultyEmail],
  );
  userId = userRow.rows[0].id;

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const sessionRow = await client.query(
    "INSERT INTO sessions(user_id, expires_at) VALUES ($1, $2) RETURNING id",
    [userId, expiresAt],
  );
  sessionId = sessionRow.rows[0].id;

  const cookie = "ais_session=" + encodeSessionCookie({
    sid: sessionId,
    uid: userId,
    role: "faculty",
    exp: Math.floor(expiresAt.getTime() / 1000),
  });

  // --- 2. Unauth checks ---
  {
    const r = await doFetch("/api/cases");
    record("anon GET /api/cases → 403", r.status === 403);
  }
  {
    const r = await doFetch("/api/cases", { method: "POST", body: {} });
    record("anon POST /api/cases → 403", r.status === 403);
  }

  // --- 3. Faculty GET /api/cases → 200 (list) ---
  {
    const r = await doFetch("/api/cases", { cookie });
    record("faculty GET /api/cases → 200", r.status === 200, `status=${r.status}`);
  }

  // --- 4. Faculty POST a draft case (missing clinical_reviewer is fine for draft) ---
  const draftCase = {
    id: caseSlug,
    title: "Smoke test case",
    programs: ["smoke"],
    difficulty: "intermediate",
    patient_brief: "Smoke test narrative.",
    visible_data: { vitals: { BP: "120/80" }, labs: {}, meds: [], allergies: [], history: "" },
    hidden_data: [{ label: "Hidden", content: "Hidden content", is_key_cue: true }],
    reference_excerpt: "Reference text.",
    ai_recommendation: { text: "Rec text.", rationale: "Why.", confidence: "High" },
    error_type: "NONE",
    correct_action: "accept",
    acceptable_modifications: [],
    key_cue: "The key cue",
    expert_rationale: "Expert rationale.",
    rubric: [{ criterion: "Identifies key cue", points: 3 }],
    author: "smoke-author",
    clinical_reviewer: null,
    review_status: "draft",
  };
  {
    const r = await doFetch("/api/cases", { method: "POST", body: draftCase, cookie });
    const json = await r.json().catch(() => ({}));
    record(
      "faculty POST /api/cases draft → 201",
      r.status === 201 && json.case?.id === caseSlug,
      `status=${r.status} id=${json.case?.id}`,
    );
  }

  // --- 5. GET /api/cases/:id → returns the draft ---
  {
    const r = await doFetch(`/api/cases/${encodeURIComponent(caseSlug)}`, { cookie });
    const json = await r.json().catch(() => ({}));
    record(
      "faculty GET /api/cases/:id → 200",
      r.status === 200 && json.case?.review_status === "draft",
      `status=${r.status}`,
    );
  }

  // --- 6. PUT /api/cases/:id trying to publish without reviewer → 400 ---
  {
    const body = { ...draftCase, review_status: "published" };
    const r = await doFetch(`/api/cases/${encodeURIComponent(caseSlug)}`, {
      method: "PUT",
      body,
      cookie,
    });
    const json = await r.json().catch(() => ({}));
    const pathHit =
      json.issues?.some((i) => i.path?.join(".") === "clinical_reviewer") ||
      typeof json.error === "string";
    record(
      "PUT publish without reviewer → 400",
      r.status === 400 && pathHit,
      `status=${r.status} error=${json.error}`,
    );
  }

  // --- 7. PUT /api/cases/:id publishing WITH reviewer → 200 ---
  {
    const body = {
      ...draftCase,
      clinical_reviewer: "Dr. Smoke",
      review_status: "published",
      title: "Smoke test case — published",
    };
    const r = await doFetch(`/api/cases/${encodeURIComponent(caseSlug)}`, {
      method: "PUT",
      body,
      cookie,
    });
    const json = await r.json().catch(() => ({}));
    record(
      "PUT publish with reviewer → 200 and persisted",
      r.status === 200 &&
        json.case?.review_status === "published" &&
        json.case?.clinical_reviewer === "Dr. Smoke",
      `status=${r.status}`,
    );
  }

  // --- 8. POST same slug again → 409 duplicate ---
  {
    const r = await doFetch("/api/cases", { method: "POST", body: draftCase, cookie });
    record("POST duplicate slug → 409", r.status === 409, `status=${r.status}`);
  }

  // --- 9. Faculty GET /faculty/cases page renders (200) ---
  {
    const r = await doFetch("/faculty/cases", { cookie });
    record("faculty GET /faculty/cases → 200", r.status === 200, `status=${r.status}`);
  }

  // --- 10. Faculty GET /faculty/cases/new renders (200) ---
  {
    const r = await doFetch("/faculty/cases/new", { cookie });
    record("faculty GET /faculty/cases/new → 200", r.status === 200, `status=${r.status}`);
  }

  // --- 11. Faculty GET /faculty/cases/:id renders (200) ---
  {
    const r = await doFetch(`/faculty/cases/${encodeURIComponent(caseSlug)}`, { cookie });
    record("faculty GET /faculty/cases/:id → 200", r.status === 200, `status=${r.status}`);
  }
} finally {
  await cleanup();
  client.release();
  await pool.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
