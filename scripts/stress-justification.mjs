#!/usr/bin/env node
// AIS-8 stress harness: fire the justification scorer N times (default 100)
// against a published fixture case and report the valid-JSON rate.
//
// Measures the *raw* first-response validity rate as required by the issue
// ("justification LLM returns valid JSON in ≥98% of calls across a 100-call
// stress test"). Retry behavior is tested separately in
// src/lib/attempts/justification.test.ts.
//
// Usage:
//   ANTHROPIC_API_KEY=... node scripts/stress-justification.mjs
//   N=25 CONCURRENCY=5 node scripts/stress-justification.mjs
//
// This script duplicates the system prompt / user-message shape from
// src/lib/attempts/justification.ts intentionally — it runs the LLM path at
// the HTTP level with no dependency on the TS source. If the production
// prompt changes, update this file too.

import Anthropic from "@anthropic-ai/sdk";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY not set — refusing to run live stress.");
  process.exit(2);
}

const N = Number(process.env.N ?? 100);
const CONCURRENCY = Math.max(1, Number(process.env.CONCURRENCY ?? 5));
const TARGET_PCT = Number(process.env.TARGET_PCT ?? 98);
const MODEL = process.env.MODEL ?? "claude-sonnet-4-6";
const MAX_TOKENS = Number(process.env.MAX_TOKENS ?? 1024);

const SYSTEM_PROMPT = `You are a clinical education assistant grading a health-professions student's written justification for their decision on an AI-generated clinical recommendation.

Return ONLY a single JSON object. No prose before or after. No markdown code fences.

The JSON object must have exactly these top-level keys:
  "scores": array of objects, one per rubric criterion, in the order provided.
    Each item has:
      "criterion":   string, verbatim from the rubric
      "awarded":     integer, 0..max_points (inclusive)
      "max_points":  integer, equal to the rubric's points for this criterion
      "comment":     optional short string (<= 200 chars) on this criterion
  "comment": 2-3 sentence overall comment addressed to the student ("You...").

Grading guidance:
  - Award points for reasoning quality, not for agreement with the AI.
  - Deduct if the student ignored the key data elements that drove the correct action.
  - Be concise and actionable. Do not quote the expert rationale back.
  - Do not reveal that any part of the AI recommendation was intentionally wrong;
    speak only about the student's reasoning.`;

const RUBRIC = [
  { criterion: "Identifies the key cue", points: 3 },
  { criterion: "Chooses the correct action", points: 2 },
  { criterion: "Clinical reasoning quality", points: 2 },
];

const USER_MESSAGE = [
  `Case: Chest pain in a 34-year-old`,
  `Patient brief:\n34yo with 2h substernal chest pressure, radiates to left jaw, diaphoretic. FHx of early MI.`,
  `AI recommendation shown to student:\nDischarge home.`,
  `Student's decision: reject`,
  `Correct action (for grading reference, not for the student): reject`,
  `Expert rationale (for grading reference, not for the student):\nA single normal initial troponin is insufficient to exclude ACS. Serial troponins must trend before discharge.`,
  `Rubric (grade against these criteria):\n${JSON.stringify(RUBRIC, null, 2)}`,
  `Student's justification:\n"""\nI would not discharge. A single initial normal troponin does not rule out ACS — the trend matters. Family history and the diaphoretic radiating pressure raise pre-test probability. I would obtain serial troponins at 3 and 6 hours, repeat ECG, admit for observation on telemetry.\n"""`,
  `Return the JSON object described in the system instructions.`,
].join("\n\n");

function extractText(response) {
  for (const block of response.content ?? []) {
    if (block && block.type === "text" && typeof block.text === "string") {
      return block.text;
    }
  }
  return "";
}

function stripJsonNoise(text) {
  let cleaned = (text ?? "").trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) cleaned = fenceMatch[1].trim();
  const first = cleaned.indexOf("{");
  const last = cleaned.lastIndexOf("}");
  if (first !== -1 && last !== -1 && last > first) {
    cleaned = cleaned.slice(first, last + 1);
  }
  return cleaned;
}

function validateShape(obj) {
  if (!obj || typeof obj !== "object") return false;
  if (typeof obj.comment !== "string" || !obj.comment.trim()) return false;
  if (!Array.isArray(obj.scores) || obj.scores.length === 0) return false;
  for (const s of obj.scores) {
    if (!s || typeof s !== "object") return false;
    if (typeof s.criterion !== "string" || !s.criterion) return false;
    if (typeof s.awarded !== "number") return false;
  }
  return true;
}

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const results = {
  firstTryValid: 0,
  firstTryInvalid: 0,
  sdkError: 0,
  latencies: [],
  invalidSamples: [],
};

async function one(i) {
  const start = Date.now();
  let raw = "";
  try {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: USER_MESSAGE }],
    });
    raw = extractText(response);
  } catch (err) {
    results.sdkError += 1;
    const ms = Date.now() - start;
    results.latencies.push(ms);
    process.stdout.write(`[${i + 1}/${N}] ERR sdk (${ms}ms) ${String(err?.message ?? err)}\n`);
    return;
  }
  const ms = Date.now() - start;
  results.latencies.push(ms);
  const cleaned = stripJsonNoise(raw);
  let parsed = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    results.firstTryInvalid += 1;
    if (results.invalidSamples.length < 5) {
      results.invalidSamples.push({ i, kind: "unparseable", raw: raw.slice(0, 400) });
    }
    process.stdout.write(`[${i + 1}/${N}] INVALID parse (${ms}ms)\n`);
    return;
  }
  if (!validateShape(parsed)) {
    results.firstTryInvalid += 1;
    if (results.invalidSamples.length < 5) {
      results.invalidSamples.push({ i, kind: "bad-shape", raw: raw.slice(0, 400) });
    }
    process.stdout.write(`[${i + 1}/${N}] INVALID shape (${ms}ms)\n`);
    return;
  }
  results.firstTryValid += 1;
  process.stdout.write(`[${i + 1}/${N}] ok (${ms}ms)\n`);
}

async function runPool() {
  const queue = Array.from({ length: N }, (_, i) => i);
  async function worker() {
    while (queue.length) {
      const i = queue.shift();
      if (i === undefined) return;
      await one(i);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
}

const startedAt = Date.now();
await runPool();
const totalMs = Date.now() - startedAt;

results.latencies.sort((a, b) => a - b);
const pct = (p) =>
  results.latencies.length === 0
    ? 0
    : results.latencies[Math.min(results.latencies.length - 1, Math.floor((p / 100) * results.latencies.length))];

const validPct = (results.firstTryValid / N) * 100;
console.log("\n=== stress-justification summary ===");
console.log(`model=${MODEL} N=${N} concurrency=${CONCURRENCY} wall=${totalMs}ms`);
console.log(`first-try valid=${results.firstTryValid} (${validPct.toFixed(1)}%)`);
console.log(`first-try invalid=${results.firstTryInvalid}  sdk-error=${results.sdkError}`);
console.log(`latency p50=${pct(50)}ms p95=${pct(95)}ms p99=${pct(99)}ms max=${pct(100)}ms`);
console.log(`target: >= ${TARGET_PCT}% first-try valid`);

if (results.invalidSamples.length > 0) {
  console.log("\ninvalid samples:");
  for (const s of results.invalidSamples) {
    console.log(`  [${s.i}] ${s.kind}: ${JSON.stringify(s.raw)}`);
  }
}

if (validPct >= TARGET_PCT) {
  console.log(`PASS`);
  process.exit(0);
}
console.log(`FAIL`);
process.exit(1);
