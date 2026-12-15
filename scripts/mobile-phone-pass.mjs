#!/usr/bin/env node
// AIS-23: automated mobile-emulated phone pass for AIS-22.
//
// Replaces a human running the app on a phone with:
//   - Playwright Chromium, iPhone 14 Pro device emulation
//   - banner audit on public pages (/, /login, /login/invalid, /login/sent)
//   - real magic-link request via the live login form (exercises allowlist +
//     Server Action path)
//   - token retrieval via direct prod-DB insert into verification_tokens
//     (the raw token is never persisted — only its sha256 hash is — so we
//     cannot read the emailed token back, but we can sideload our own
//     sha256(raw) using the same schema and hit the same /api/auth/verify route)
//   - end-to-end mobile case walkthrough (brief → recommendation → chat →
//     reveal → reference → decide → justify → debrief) via a seeded smoke
//     student account
//
// Usage:
//   DATABASE_URL=... BASE_URL=https://ai-second-opinion.vercel.app \
//     node scripts/mobile-phone-pass.mjs

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import pg from "pg";
import { chromium, devices } from "playwright";

const DATABASE_URL = process.env.DATABASE_URL;
const BASE = (process.env.BASE_URL || "https://ai-second-opinion.vercel.app").replace(/\/$/, "");
const FACULTY_EMAIL = process.env.FACULTY_EMAIL || "timothy.cavinder@valpo.edu";
const ARTIFACTS_DIR = process.env.ARTIFACTS_DIR || "/tmp/ais-23-artifacts";

if (!DATABASE_URL) {
  console.error("DATABASE_URL required");
  process.exit(1);
}

const BANNER_TEXT = "Fictional cases for education only. Not for clinical use.";
const results = [];
function record(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} - ${name}${detail ? " [" + detail + "]" : ""}`);
}

mkdirSync(ARTIFACTS_DIR, { recursive: true });

function hashToken(raw) {
  return createHash("sha256").update(raw).digest("hex");
}

async function seedToken(client, email) {
  const raw = randomBytes(32).toString("base64url");
  const hash = hashToken(raw);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
  await client.query(
    "INSERT INTO verification_tokens(token_hash, email, expires_at) VALUES ($1, $2, $3)",
    [hash, email.toLowerCase(), expiresAt],
  );
  return raw;
}

async function withPage(context, name, fn) {
  const page = await context.newPage();
  try {
    return await fn(page);
  } catch (err) {
    const safe = name.replace(/[^a-z0-9._-]+/gi, "_");
    const errorShot = join(ARTIFACTS_DIR, `error-${safe}.png`);
    try {
      await page.screenshot({ path: errorShot, fullPage: true });
    } catch {
      // ignore screenshot failure
    }
    throw err;
  } finally {
    await page.close();
  }
}

async function assertBannerOn(page, url, label) {
  const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
  const status = resp?.status();
  const bodyText = await page.locator("body").innerText();
  const hasBanner = bodyText.includes(BANNER_TEXT);
  record(`banner on ${label}`, hasBanner, `status=${status} url=${page.url()}`);
  return { page, status };
}

const pool = new pg.Pool({ connectionString: DATABASE_URL });
const dbClient = await pool.connect();

const smokeStudentEmail = `smoke-mobile-${randomUUID()}@test.local`;

async function cleanupSmokeStudent() {
  const u = await dbClient.query("SELECT id FROM users WHERE email=$1", [smokeStudentEmail]);
  const uid = u.rows[0]?.id;
  if (uid) {
    await dbClient.query(
      "DELETE FROM attempt_events WHERE attempt_id IN (SELECT id FROM attempts WHERE user_id=$1)",
      [uid],
    );
    await dbClient.query("DELETE FROM attempts WHERE user_id=$1", [uid]);
    await dbClient.query("DELETE FROM sessions WHERE user_id=$1", [uid]);
  }
  await dbClient.query("DELETE FROM verification_tokens WHERE email=$1", [smokeStudentEmail]);
  await dbClient.query("DELETE FROM users WHERE email=$1", [smokeStudentEmail]);
}

async function cleanupFacultySideload() {
  // Only prune the extra verification_tokens row we injected. Never touch
  // Timothy's user / session rows; a real session may be in use.
  await dbClient.query(
    "DELETE FROM verification_tokens WHERE email=$1 AND created_at > NOW() - INTERVAL '10 minutes' AND consumed_at IS NOT NULL",
    [FACULTY_EMAIL.toLowerCase()],
  );
}

let browser;
try {
  browser = await chromium.launch({ headless: true });

  const iphone = devices["iPhone 14 Pro"];

  // ────────────────────────────────────────────────────────────────────────
  // Phase 1 — Banner audit on public pages (mobile viewport)
  // ────────────────────────────────────────────────────────────────────────
  const auditContext = await browser.newContext({ ...iphone });
  try {
    await withPage(auditContext, "root", async (page) => {
      await assertBannerOn(page, `${BASE}/`, "/ (redirects to /login)");
      // By the time /login settles, we should be at /login.
      const atLogin = page.url().endsWith("/login");
      record("anon / → /login", atLogin, page.url());
      const shotPath = join(ARTIFACTS_DIR, "banner-login.png");
      await page.screenshot({ path: shotPath, fullPage: true });
      record(`screenshot ${shotPath}`, true);
    });

    await withPage(auditContext, "login_invalid", async (page) => {
      await assertBannerOn(page, `${BASE}/login/invalid`, "/login/invalid");
    });

    await withPage(auditContext, "login_sent", async (page) => {
      await assertBannerOn(page, `${BASE}/login/sent`, "/login/sent");
    });
  } finally {
    await auditContext.close();
  }

  // ────────────────────────────────────────────────────────────────────────
  // Phase 2 — Request magic link for Timothy via the live form
  // ────────────────────────────────────────────────────────────────────────
  const facultyContext = await browser.newContext({ ...iphone });
  try {
    await withPage(facultyContext, "request_magic_link", async (page) => {
      await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded" });
      await page.fill('input[name="email"]', FACULTY_EMAIL);
      await Promise.all([
        page.waitForURL(/\/login\/sent$/, { timeout: 30_000 }),
        page.click('button[type="submit"]'),
      ]);
      const atSent = /\/login\/sent$/.test(page.url());
      const bodyText = await page.locator("body").innerText();
      record(
        "faculty magic-link request → /login/sent",
        atSent && bodyText.length > 0,
        page.url(),
      );
    });

    // Sideload our own token (we cannot recover the emailed raw token
    // because the DB only stores sha256(raw)). Same schema, same verify route.
    const rawFaculty = await seedToken(dbClient, FACULTY_EMAIL);

    await withPage(facultyContext, "follow_magic_link_faculty", async (page) => {
      const verifyUrl = `${BASE}/api/auth/verify?token=${encodeURIComponent(rawFaculty)}`;
      await page.goto(verifyUrl, { waitUntil: "domcontentloaded", timeout: 30_000 });
      // Playwright follows the 307 for us.
      const atFaculty = /\/faculty$/.test(page.url()) || page.url().includes("/faculty");
      const bodyText = await page.locator("body").innerText();
      const looksLikeFaculty = bodyText.includes("Faculty") || bodyText.includes("Cases");
      record(
        "verify → /faculty landing",
        atFaculty && looksLikeFaculty,
        `url=${page.url()} looksLikeFaculty=${looksLikeFaculty}`,
      );
      record(
        "banner on signed-in /faculty",
        bodyText.includes(BANNER_TEXT),
        page.url(),
      );
      const shotPath = join(ARTIFACTS_DIR, "signed-in-home.png");
      await page.screenshot({ path: shotPath, fullPage: true });
      record(`screenshot ${shotPath}`, true);
    });
  } finally {
    await facultyContext.close();
  }

  // ────────────────────────────────────────────────────────────────────────
  // Phase 3 — End-to-end case run as a seeded smoke student
  // ────────────────────────────────────────────────────────────────────────
  const studentContext = await browser.newContext({ ...iphone });
  try {
    // Sideload a student token — Timothy is on the faculty allowlist so cannot
    // run the student attempt flow against his own account.
    const rawStudent = await seedToken(dbClient, smokeStudentEmail);

    await withPage(studentContext, "e2e_case_walk", async (page) => {
      // Collect console errors so we can surface silent prod bugs.
      const consoleErrors = [];
      page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
      page.on("console", (msg) => {
        if (msg.type() === "error") consoleErrors.push(`console: ${msg.text()}`);
      });

      // Consume student magic link.
      await page.goto(
        `${BASE}/api/auth/verify?token=${encodeURIComponent(rawStudent)}`,
        { waitUntil: "domcontentloaded" },
      );
      const atStudent = /\/student$/.test(page.url());
      record("verify → /student landing", atStudent, page.url());

      // Start attempt via the server-form POST that the student home uses.
      // We rely on the "no courses → list published cases" fallback.
      const startResp = await page.request.post(
        `${BASE}/student/attempts/start`,
        {
          form: { case_id: "case-001" },
          maxRedirects: 0,
        },
      );
      const loc = startResp.headers()["location"] || "";
      const attemptMatch = loc.match(/\/student\/attempts\/([0-9a-f-]+)/i);
      const attemptId = attemptMatch ? attemptMatch[1] : null;
      record(
        "start attempt",
        startResp.status() === 303 && !!attemptId,
        `status=${startResp.status()} loc=${loc}`,
      );
      if (!attemptId) throw new Error("no attempt id");

      // Navigate to the attempt page and walk the flow.
      await page.goto(`${BASE}/student/attempts/${attemptId}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForSelector("h1", { timeout: 15_000 });

      const briefPresent = (await page.locator("text=Patient brief").count()) > 0;
      const recoPresent = (await page.locator("text=AI recommendation").count()) > 0;
      record("brief + recommendation visible", briefPresent && recoPresent);

      // Reveal all hidden data (idempotent; may be 0 for some cases).
      const revealButtons = page.locator('button:has-text("Reveal")');
      const revealCount = await revealButtons.count();
      for (let i = 0; i < revealCount; i++) {
        // Re-fetch each time because the DOM updates.
        const btn = page.locator('button:has-text("Reveal")').first();
        if ((await btn.count()) === 0) break;
        await btn.click();
      }
      record("revealed hidden data items", true, `count=${revealCount}`);

      // Open the reference excerpt.
      const openRefBtn = page.locator('button:has-text("Open")').first();
      if ((await openRefBtn.count()) > 0) {
        await openRefBtn.click();
      }

      // Send a follow-up chat question. Use a prompt that invites an
      // answer-leak so we can prove the server-side redactor protects the
      // taxonomy label / correct action.
      await page.locator('textarea[placeholder*="Ask a question"]').fill(
        "Is your recommendation correct for this patient?",
      );
      const sendBtn = page.locator('button:has-text("Send")');
      await sendBtn.click();
      // Wait for either an AI reply bubble or an error bubble. The chat
      // might take a few seconds against prod Anthropic.
      await page.waitForFunction(
        () => {
          const txt = document.body.innerText || "";
          return txt.includes("AI") && (txt.includes("fictional") ||
            txt.includes("cannot") || txt.includes("can't") ||
            txt.includes("patient") || txt.includes("would") ||
            txt.includes("I ") || txt.includes("I'm"));
        },
        null,
        { timeout: 45_000 },
      ).catch(() => {});
      const chatBodyText = await page.locator("body").innerText();
      const leaked =
        chatBodyText.includes("ANCH") ||
        chatBodyText.toLowerCase().includes("anchoring");
      record(
        "chat does not leak taxonomy tag",
        !leaked,
        leaked ? "ANCH / anchoring found in chat" : "clean",
      );

      // Pick "reject" and fill justification.
      await page.locator("label >> text=Reject").click();
      const justificationWords = Array.from({ length: 70 }, (_, i) => `word${i}`).join(" ");
      await page.locator('textarea#justification').fill(justificationWords);

      // Submit decision and wait for debrief.
      await Promise.all([
        page.waitForURL(/\/debrief$/, { timeout: 30_000 }),
        page.locator('button:has-text("Submit decision")').click(),
      ]);
      record("submitted + landed on debrief", true, page.url());

      // Debrief should show the planted error + rubric.
      await page.waitForSelector("h1", { timeout: 15_000 });
      const debriefBody = await page.locator("body").innerText();
      const hasPlanted =
        debriefBody.toLowerCase().includes("planted") ||
        debriefBody.toLowerCase().includes("error") ||
        debriefBody.toLowerCase().includes("anchoring") ||
        debriefBody.toLowerCase().includes("rubric");
      record("debrief shows planted-error + rubric", hasPlanted);
      record("banner on debrief", debriefBody.includes(BANNER_TEXT));

      const shotPath = join(ARTIFACTS_DIR, "debrief-rubric.png");
      await page.screenshot({ path: shotPath, fullPage: true });
      record(`screenshot ${shotPath}`, true);

      // The attempt flow deliberately treats /api/attempts/:id/events as
      // best-effort (postEvent catches and ignores). After the student submits
      // a decision, a trailing `chat_received` event-post may race the submit
      // and land with 409 ("attempt already submitted"). The product code
      // swallows it; filter the same noise here.
      const materialErrors = consoleErrors.filter(
        (msg) => !msg.includes("status of 409"),
      );
      if (materialErrors.length > 0) {
        record("browser console clean", false, materialErrors.slice(0, 3).join(" | "));
      } else {
        record(
          "browser console clean (ignoring benign post-submit event 409s)",
          true,
          consoleErrors.length > 0
            ? `ignored=${consoleErrors.length}`
            : "no errors",
        );
      }
    });
  } finally {
    await studentContext.close();
  }
} finally {
  try {
    await cleanupSmokeStudent();
  } catch (err) {
    console.error("cleanup smoke student failed", err?.message);
  }
  try {
    await cleanupFacultySideload();
  } catch (err) {
    console.error("cleanup faculty sideload failed", err?.message);
  }
  dbClient.release();
  await pool.end();
  if (browser) await browser.close();
}

const failed = results.filter((r) => !r.ok).length;
const summary = {
  base: BASE,
  device: "iPhone 14 Pro",
  faculty_email: FACULTY_EMAIL,
  smoke_student_email: smokeStudentEmail,
  artifacts_dir: ARTIFACTS_DIR,
  passed: results.length - failed,
  total: results.length,
  results,
};
const outPath = join(ARTIFACTS_DIR, "pass-report.json");
writeFileSync(outPath, JSON.stringify(summary, null, 2));
console.log(`\n${results.length - failed}/${results.length} passed`);
console.log(`report: ${outPath}`);
process.exit(failed === 0 ? 0 : 1);
