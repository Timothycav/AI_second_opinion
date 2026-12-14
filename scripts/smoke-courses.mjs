// Smoke test for the faculty courses / case sets / assignments flow (AIS-9).
// Seeds minimal fixtures (faculty + student users + a published case), mints
// signed session cookies with the app's AUTH_SECRET, and drives the real
// routes:
//   - faculty pages render
//   - student /join/[code] enrolls (idempotent)
//   - student home shows the assigned case set
//   - /student/assignments/[id] lists the cases in the set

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

const facultyEmail = `smoke-courses-faculty-${randomUUID()}@test.local`;
const studentEmail = `smoke-courses-student-${randomUUID()}@test.local`;
const caseSlug = `smoke-courses-case-${randomUUID().slice(0, 8)}`;
const joinCode = `S${Math.random().toString(36).slice(2, 7).toUpperCase().replace(/[01OIL]/g, "X")}`;

let facultyUserId = null;
let studentUserId = null;
let facultySessionId = null;
let studentSessionId = null;
let courseId = null;
let caseSetId = null;
let assignmentId = null;
let caseRowId = null;

async function cleanup() {
  if (assignmentId) await client.query("DELETE FROM assignments WHERE id = $1", [assignmentId]);
  if (courseId) await client.query("DELETE FROM enrollments WHERE course_id = $1", [courseId]);
  if (courseId) await client.query("DELETE FROM courses WHERE id = $1", [courseId]);
  if (caseSetId) await client.query("DELETE FROM case_set_cases WHERE case_set_id = $1", [caseSetId]);
  if (caseSetId) await client.query("DELETE FROM case_sets WHERE id = $1", [caseSetId]);
  if (caseRowId) await client.query("DELETE FROM cases WHERE id = $1", [caseRowId]);
  for (const sid of [facultySessionId, studentSessionId]) {
    if (sid) await client.query("DELETE FROM sessions WHERE id = $1", [sid]);
  }
  for (const uid of [facultyUserId, studentUserId]) {
    if (uid) await client.query("DELETE FROM users WHERE id = $1", [uid]);
  }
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
  // --- 1. Seed users + sessions ---
  const facultyRow = await client.query(
    "INSERT INTO users(email, role) VALUES ($1, 'faculty') RETURNING id",
    [facultyEmail],
  );
  facultyUserId = facultyRow.rows[0].id;
  const studentRow = await client.query(
    "INSERT INTO users(email, role) VALUES ($1, 'student') RETURNING id",
    [studentEmail],
  );
  studentUserId = studentRow.rows[0].id;

  const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
  const facultySession = await client.query(
    "INSERT INTO sessions(user_id, expires_at) VALUES ($1, $2) RETURNING id",
    [facultyUserId, expiresAt],
  );
  facultySessionId = facultySession.rows[0].id;
  const studentSession = await client.query(
    "INSERT INTO sessions(user_id, expires_at) VALUES ($1, $2) RETURNING id",
    [studentUserId, expiresAt],
  );
  studentSessionId = studentSession.rows[0].id;

  const facultyCookie =
    "ais_session=" +
    encodeSessionCookie({
      sid: facultySessionId,
      uid: facultyUserId,
      role: "faculty",
      exp: Math.floor(expiresAt.getTime() / 1000),
    });
  const studentCookie =
    "ais_session=" +
    encodeSessionCookie({
      sid: studentSessionId,
      uid: studentUserId,
      role: "student",
      exp: Math.floor(expiresAt.getTime() / 1000),
    });

  // --- 2. Seed one published case, one course, one case set, one assignment.
  //        We seed at the SQL layer so the smoke doesn't depend on being
  //        able to drive server actions over HTTP. Helper unit tests cover
  //        the pure logic (join-code, none-fraction).
  const caseInsert = await client.query(
    `INSERT INTO cases (
       slug, title, difficulty, patient_brief,
       visible_data, hidden_data, reference_excerpt, ai_recommendation,
       error_type, correct_action, acceptable_modifications,
       key_cue, expert_rationale, rubric,
       author, clinical_reviewer, review_status, programs
     ) VALUES (
       $1, $2, 'intermediate', 'Patient brief for courses smoke.',
       $3::jsonb, '[]'::jsonb, 'Ref excerpt.', $4::jsonb,
       'NONE', 'accept', ARRAY[]::text[],
       'Key cue.', 'Expert rationale.', '[]'::jsonb,
       'smoke', 'Dr. Smoke', 'published', ARRAY['smoke']::text[]
     ) RETURNING id`,
    [
      caseSlug,
      "Courses smoke — case",
      JSON.stringify({ vitals: {}, labs: {}, meds: [], allergies: [], history: "" }),
      JSON.stringify({ text: "Rec.", rationale: "Why.", confidence: "High" }),
    ],
  );
  caseRowId = caseInsert.rows[0].id;

  const courseInsert = await client.query(
    `INSERT INTO courses (faculty_user_id, name, term, join_code)
     VALUES ($1, 'Courses smoke course', 'Spring 2027', $2)
     RETURNING id, join_code`,
    [facultyUserId, joinCode],
  );
  courseId = courseInsert.rows[0].id;
  const persistedJoinCode = courseInsert.rows[0].join_code;

  const setInsert = await client.query(
    `INSERT INTO case_sets (faculty_user_id, name, none_fraction_bp)
     VALUES ($1, 'Smoke set — week 1', 10000)
     RETURNING id`,
    [facultyUserId],
  );
  caseSetId = setInsert.rows[0].id;
  await client.query(
    "INSERT INTO case_set_cases (case_set_id, case_id, order_index) VALUES ($1, $2, 0)",
    [caseSetId, caseRowId],
  );

  const dueAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  const assignmentInsert = await client.query(
    `INSERT INTO assignments (course_id, case_set_id, due_at, assigned_by_user_id)
     VALUES ($1, $2, $3, $4) RETURNING id`,
    [courseId, caseSetId, dueAt, facultyUserId],
  );
  assignmentId = assignmentInsert.rows[0].id;

  // --- 3. Faculty pages render ---
  {
    const r = await doFetch("/faculty/courses", { cookie: facultyCookie });
    const body = await r.text();
    record(
      "faculty GET /faculty/courses → 200 shows course + join code",
      r.status === 200 && body.includes(persistedJoinCode) && body.includes("Courses smoke course"),
      `status=${r.status}`,
    );
  }
  {
    const r = await doFetch(`/faculty/courses/${courseId}`, { cookie: facultyCookie });
    const body = await r.text();
    record(
      "faculty GET /faculty/courses/[id] → 200 shows roster + assigned set",
      r.status === 200 && body.includes("Smoke set — week 1") && body.includes(persistedJoinCode),
      `status=${r.status}`,
    );
  }
  {
    const r = await doFetch("/faculty/case-sets", { cookie: facultyCookie });
    const body = await r.text();
    record(
      "faculty GET /faculty/case-sets → 200 shows set",
      r.status === 200 && body.includes("Smoke set — week 1"),
      `status=${r.status}`,
    );
  }

  // --- 4. Student visits /join/[code] (first time → enrolls, status=new) ---
  {
    const r = await doFetch(`/join/${persistedJoinCode}`, { cookie: studentCookie });
    const location = r.headers.get("location") ?? "";
    record(
      "student GET /join/[code] → 307 to /student?joined=…&status=new",
      (r.status === 307 || r.status === 302) &&
        location.includes("/student") &&
        location.includes(`joined=${courseId}`) &&
        location.includes("status=new"),
      `status=${r.status} location=${location}`,
    );
  }
  // Second visit → already enrolled
  {
    const r = await doFetch(`/join/${persistedJoinCode}`, { cookie: studentCookie });
    const location = r.headers.get("location") ?? "";
    record(
      "student GET /join/[code] again → status=existing",
      (r.status === 307 || r.status === 302) && location.includes("status=existing"),
      `status=${r.status} location=${location}`,
    );
  }
  // Enrollment row exists exactly once
  {
    const rows = await client.query(
      "SELECT COUNT(*)::int AS c FROM enrollments WHERE course_id = $1 AND student_user_id = $2",
      [courseId, studentUserId],
    );
    record(
      "enrollment is idempotent (exactly 1 row)",
      rows.rows[0].c === 1,
      `count=${rows.rows[0].c}`,
    );
  }

  // --- 5. Student home shows the assignment ---
  {
    const r = await doFetch("/student", { cookie: studentCookie });
    const body = await r.text();
    record(
      "student GET /student → 200 shows assigned set + course",
      r.status === 200 &&
        body.includes("Smoke set — week 1") &&
        body.includes("Courses smoke course"),
      `status=${r.status}`,
    );
  }

  // --- 6. Student assignment detail lists the case ---
  {
    const r = await doFetch(`/student/assignments/${assignmentId}`, { cookie: studentCookie });
    const body = await r.text();
    record(
      "student GET /student/assignments/[id] → 200 lists case",
      r.status === 200 && body.includes("Courses smoke — case"),
      `status=${r.status}`,
    );
  }

  // --- 7. Join-code normalization: lowercase still finds course ---
  //    (Spaces/hyphens in the URL don't survive Next.js dynamic routing in
  //    the way we'd need; the /student/join GET handler normalizes those
  //    before redirecting here. Covered at the handler layer.)
  {
    const munged = persistedJoinCode.toLowerCase();
    const r = await doFetch(`/join/${munged}`, { cookie: studentCookie });
    const location = r.headers.get("location") ?? "";
    record(
      "student GET /join/<lowercased> normalizes and redirects",
      (r.status === 307 || r.status === 302) && location.includes(`joined=${courseId}`),
      `status=${r.status} code=${persistedJoinCode} munged=${munged} location=${location}`,
    );
  }
  // Handler path: /student/join?code=<messy> redirects to /join/<CLEAN>
  {
    const messy = ` ${persistedJoinCode
      .split("")
      .map((c, i) => (i % 2 === 0 ? c.toLowerCase() : c))
      .join(" ")} `;
    const r = await doFetch(
      `/student/join?code=${encodeURIComponent(messy)}`,
      { cookie: studentCookie },
    );
    const location = r.headers.get("location") ?? "";
    record(
      "student GET /student/join normalizes messy input and bounces to /join/<code>",
      (r.status === 307 || r.status === 302) && location.includes(`/join/${persistedJoinCode}`),
      `status=${r.status} code=${persistedJoinCode} messy="${messy}" location=${location}`,
    );
  }

  // --- 8. Unknown join code shows the not-found page (still 200) ---
  {
    const r = await doFetch("/join/ZZZZZZ", { cookie: studentCookie });
    const body = await r.text();
    record(
      "student GET /join/<unknown> → 200 Invite not found",
      r.status === 200 && body.includes("Invite not found"),
      `status=${r.status}`,
    );
  }

  // --- 9. Join as faculty → 200 "signed in as faculty" (does not enroll) ---
  {
    const r = await doFetch(`/join/${persistedJoinCode}`, { cookie: facultyCookie });
    const body = await r.text();
    record(
      "faculty GET /join/[code] → 200 wrong-account page (no enroll)",
      r.status === 200 && body.includes("Signed in as faculty"),
      `status=${r.status}`,
    );
  }
} finally {
  await cleanup();
  client.release();
  await pool.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(`\n${results.length - failed}/${results.length} passed`);
process.exit(failed === 0 ? 0 : 1);
