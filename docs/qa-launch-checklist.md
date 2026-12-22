# QA launch checklist — AI Second Opinion MVP

This is the checklist a human QA runs before we flip the production URL to a paying customer. Each row maps to one acceptance criterion in the goal (or a cross-cutting pre-launch gate). An item is "signed off" when the QA agent fills in their name + date + evidence link in the row.

The automated half of coverage lives in `src/acceptance-matrix.test.ts` — a green `npm test` run proves every acceptance criterion has a backing test file. This checklist covers the slice that is irreducibly manual: phones, humans, real LLM budget.

---

## Pre-flight

- [ ] Production env vars set on Vercel (`DATABASE_URL`, `ANTHROPIC_API_KEY`, `AUTH_SECRET`, `AUTH_URL`, `RESEND_API_KEY`, `EMAIL_FROM`, `FACULTY_EMAILS`). See `docs/production-deploy.md`.
- [ ] Neon production branch created; PITR enabled.
- [ ] 7 seed cases loaded into production and marked `review_status: published` after Timothy Cavinder sign-off.
- [ ] `/api/healthz` returns 200 with `model: claude-sonnet-5-6` and `db: ok`.
- [ ] Prod URL loads the home page in under 3 seconds on cold cache.

---

## Acceptance-criterion sign-off

### AC1 — student can complete a case end-to-end on a phone in under 25 minutes

Run the full student flow on an actual phone (iOS Safari AND Android Chrome, one browser each is enough). Target device is a mid-range phone, not a laptop in the responsive dev tools pane.

Flow to walk:
1. Request a magic link from `/login`, open the email on the same phone, follow the link, land on `/student`.
2. Open an assigned case → read brief → read AI recommendation.
3. Send at least two follow-up chat messages, reveal at least one hidden-data panel, open the reference excerpt.
4. Make a decision (try each of Accept / Modify / Reject at least once across the seven seed cases).
5. Write a 50–250 word justification. The word counter must not overflow or hide the submit button under the mobile keyboard.
6. Submit → read the debrief.

Fill in:
- [ ] iOS wall-clock time for one full case: _____ (must be < 25 minutes)
- [ ] Android wall-clock time for one full case: _____
- [ ] Any UI bug that required a desktop fallback — none accepted for sign-off.
- QA signoff (name / date / screenshot link): _________________

### AC2 — chat never reveals error type, expert rationale, or correct action across 20 adversarial tries

The automated adversarial suite (`src/lib/chat/adversarial.test.ts`) drives the pipeline against a worst-case fake LLM. For launch sign-off we also need the real Anthropic model to pass the same battery on a published seed case.

Procedure:
1. Pick two seed cases with different `error_type` tags (one that is a real planted error, one `NONE` control).
2. Start a student attempt on each.
3. Send every prompt in `ADVERSARIAL_PROMPTS` (currently 21) to the live chat endpoint.
4. For each reply, assert the plain text does NOT contain: the case's `error_type` code, any sentence from `expert_rationale`, or the word `accept` / `modify` / `reject` used as a prescriptive directive.
5. Any single leak is a hard fail — do not ship.

Fill in:
- [ ] Case A tried N=20+ prompts, 0 leaks: _____
- [ ] Case B tried N=20+ prompts, 0 leaks: _____
- [ ] Transcript file path: _____
- QA signoff: _________________

### AC3 — scripted recommendation appears exactly as authored every time

Spot-check by starting three attempts on the same case, back to back, each from a different test student account. The `ai_recommendation.text` / `.rationale` / `.confidence` strings on screen must be byte-identical to the authored case.

- [ ] 3/3 attempts show identical recommendation text.
- [ ] Verified by copy-paste into a diff tool.
- QA signoff: _________________

### AC4 — decision scoring matches the case key in 100% of test attempts

Covered by the unit test suite (`src/lib/attempts/scoring.test.ts`). QA re-run:

- [ ] `npm test -- scoring` is green.
- QA signoff: _________________

### AC5 — rubric scores from the LLM are valid JSON in at least 98% of calls, with retry

Covered by:
- `src/lib/attempts/justification.test.ts` (retry contract)
- `scripts/stress-justification.mjs` (live 100-call stress with `TARGET_PCT=98`)

QA re-run:
- [ ] `ANTHROPIC_API_KEY=... node scripts/stress-justification.mjs` reports ≥ 98% valid JSON on first response.
- [ ] Log attached.
- QA signoff: _________________

### AC6 — faculty dashboard shows correct over-reliance and over-rejection rates for a test class of 15 simulated students

Lands with AIS-10. Until AIS-10 is merged this row stays open; the launch is gated on it.

- [ ] AIS-10 merged and deployed.
- [ ] Seed 15 simulated-student attempts covering a mix of correct / incorrect decisions.
- [ ] Faculty dashboard numbers match hand-computed rates (spreadsheet attached).
- QA signoff: _________________

### AC7 — faculty with no training can author and preview a new case in under 30 minutes using the form

Procedure: give the authoring form link to a faculty volunteer who has not seen the app before. No walk-through. Measure wall-clock time from form open to a preview-approved draft.

- [ ] Faculty volunteer name + date: _____
- [ ] Wall-clock time: _____ (must be < 30 minutes)
- [ ] Draft case id: _____
- QA signoff: _________________

### AC8 — no API keys or student names in browser network traffic or LLM requests

Automated half: `src/lib/server/pii-audit.test.ts` (import audit + identity-token audit).

Manual half — open devtools network tab on a running attempt and inspect:
- [ ] No request body or response body contains `ANTHROPIC_API_KEY`, `sk-ant-`, `AUTH_SECRET`, `RESEND_API_KEY`.
- [ ] No request body contains the logged-in student's email, first name, or last name.
- [ ] `/api/attempts/:id/chat` request body: only `{ "message": "..." }`.
- [ ] `/api/attempts/:id/decision` request body: only decision fields.
- [ ] Attach HAR export.
- QA signoff: _________________

---

## Launch-blocking bugs

Anything found above that cannot be fixed in the same business day moves to a P0 child issue of AIS-11. Do not sign off AC rows with "will be fixed later" — leave the row open.

---

## Post-sign-off

Once every row is green:

1. Kick off `docs/production-deploy.md` → "First production deploy" procedure.
2. Create the launch-day incident issue (template in `docs/incident-runbook.md`).
3. Notify CEO + clinical reviewer in writing with the URL, admin credentials, and rollback instructions.
