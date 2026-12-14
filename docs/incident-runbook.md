# Incident runbook — launch week

Use when the prod URL is misbehaving. Written for a single on-call CTO plus the CEO reachable within an hour.

## Severity

| Sev | Definition | Response time | Example |
|---|---|---|---|
| **P0** | Site down OR student data at risk OR a case leaking the answer | Immediate, drop everything | 500s on `/student`, `/api/healthz` fails, chat leaks an `expert_rationale` |
| **P1** | Core flow degraded but working around is possible | < 1 hour | Chat latency > 20s, intermittent 500s, magic-link email delayed > 5 min |
| **P2** | Cosmetic or non-blocking | Next business day | Metric label typo, dashboard chart misaligned |

## First five minutes (any sev)

1. **Acknowledge** in the incident channel (Slack / email to CEO) — at minimum "SEV<N>: <one-line symptom>, investigating".
2. **Create an incident issue** in Paperclip under the AI Second Opinion goal. Title: `Incident YYYY-MM-DD: <symptom>`. Pre-fill the template at the bottom of this doc.
3. **Open the three consoles** in separate tabs: Vercel deployments, Neon monitoring, Anthropic usage.
4. **If P0, consider immediate rollback** (see `docs/production-deploy.md` → Rollback). You can always roll back and then investigate.

## Triage flowchart

```
Is the site returning 200 on /api/healthz?
├── NO  → App or DB is down.
│          Check Vercel deployment status + logs.
│          If the latest deploy introduced it → rollback.
│          If healthz shows db.ok=false → jump to "Neon pool exhaustion / DB down".
│          If healthz shows model=unknown → jump to "LLM 500s".
└── YES → Site is up; narrow to the failing feature:
          Student login fails → "Magic-link / Resend"
          Chat 500s / slow → "LLM 500s"
          Dashboard 500s → "Neon pool exhaustion"
          Case content shows wrong text → "Bad case data"
          Cost alert fires → "Cost spike"
```

## Playbooks

### LLM 500s (Anthropic unreachable / errors)

Symptoms: `/api/attempts/:id/chat` returns 502 `llm_error`. Debrief page shows "feedback unavailable".

1. Anthropic status: https://status.anthropic.com — if degraded, broadcast to users on the home page banner, wait it out.
2. Check `ANTHROPIC_API_KEY` is still valid: `curl -H "x-api-key: $ANTHROPIC_API_KEY" https://api.anthropic.com/v1/messages ...` (minimal request). If 401 → key was revoked; roll a new one and update Vercel env + redeploy.
3. Check Anthropic usage for a cap hit. If daily cap reached, raise the cap in the console (CEO-owned billing) or temporarily degrade: set an env flag to short-circuit the chat to a maintenance message. (TODO: add `LLM_MAINTENANCE_MODE` env var — first-use follow-up issue.)
4. For transient 5xx, the chat already surfaces `llm_error` cleanly. No code change needed — monitor and move on.

### Neon pool exhaustion / DB down

Symptoms: `/api/healthz` reports `db.ok=false`, OR pages intermittently return 500 with `Error: too many connections`.

1. Confirm in Neon → Monitoring → active connections. If at pool ceiling:
   - Short-term: redeploy to recycle connections.
   - Medium-term: raise the Neon compute size one step (CEO approval for the cost delta).
   - Long-term: audit new code for missing `db` singleton reuse; connection must come from `src/db/client.ts`, not a fresh `new Pool()`.
2. If Neon itself is down: https://neon.tech/status. Communicate on the banner; there is no data-loss risk because the app is read-mostly from the student's perspective.
3. If a single bad query is pinning the DB: identify in Neon's slow-query log, kill it with `SELECT pg_cancel_backend(<pid>)`, then open a code issue.

### Magic-link / Resend delivery

Symptoms: user says "I never got the email".

1. Resend dashboard → Logs → filter on the user's email.
   - If delivered + spam → ask the user to check junk; verify SPF/DKIM is still green on the sending domain.
   - If bounced → bounce reason tells you what to fix (invalid address, mailbox full, blocked).
   - If not even attempted → check Vercel function logs for the failing POST; the failure path logs the raw error.
2. Fallback: issue a manual magic link from a prod SQL session:
   ```sql
   -- Generate a token the exact same way the app does. See scripts/smoke-auth.mjs for the ritual.
   -- Hand the resulting /api/auth/verify?token=... URL to the user privately.
   ```
3. Never share a token in Slack or email with other recipients — treat it like a one-time password.

### Session cookie breakage

Symptoms: everyone is logged out suddenly, or /student redirects to /login in a loop.

1. Did `AUTH_SECRET` change? If yes, every existing cookie is now invalid — expected. Communicate and move on.
2. Did the app bump the `exp` interval? Rolling the cookie format is a migration — never do this in an incident; roll back the deploy instead.
3. If a single user is stuck: ask them to delete cookies for the domain, log in again. If it recurs, pull their row from `sessions` and inspect.

### Bad case data (clinical correctness bug)

Symptoms: faculty / student reports the case shows the wrong recommendation, the wrong error type, or the debrief doesn't match the key cue.

1. **Immediately** hide the case from new assignments. Fastest path:
   ```sql
   update cases set review_status = 'reviewed' where slug = '<bad-slug>';
   ```
   (`published` is the only status that gates assignment; downgrading to `reviewed` is a reversible soft-delete.)
2. Flag in-flight attempts: `select id, started_at from attempts where case_id = (select id from cases where slug='<bad-slug>') and submitted_at is null;`. Decide per-student whether to void or let them finish with a note.
3. File a child issue under AIS-11, assign to the clinical reviewer (Timothy Cavinder, routed via CEO).
4. Do NOT edit the case in place while attempts exist on it — we lose the ability to reconstruct what the student saw. Clone the case to a new slug with the fix; publish the new one; keep the old one unpublished for audit.

### Cost spike

Symptoms: Anthropic daily spend alert fires. Vercel function invocations spike. Neon compute-hours climb.

1. Anthropic: identify which attempt(s) are burning tokens. `attempt_events` has the chat turn count per attempt — find any single attempt with > 40 chat turns (the cap should prevent this; if not, the cap enforcement is broken).
2. Vercel: look for one IP hammering a route. If a single student is responsible, their account can be revoked from `users` as a stopgap.
3. Neon: likely a missing index. Capture the slow query, file a P2 issue, add the index.
4. If spend is going to exceed the monthly cap: communicate to CEO, decide whether to raise the cap or temporarily disable the chat (see LLM maintenance mode above).

## Rollback decision

Ask one question: **does rolling back make this incident smaller?**

- If YES (the current deployment caused it) → roll back in Vercel (~30s), THEN investigate.
- If NO (DB migration, external service down, data issue) → investigation first.

Default to rolling back if you're not sure.

## Incident issue template

Paste into the Paperclip issue body:

```markdown
## Summary
<one sentence: what is broken, who is affected>

## Severity
P0 | P1 | P2

## Timeline (UTC)
- HH:MM — detected (how)
- HH:MM — acknowledged
- HH:MM — rolled back / mitigated
- HH:MM — resolved

## Impact
- Users affected:
- Data affected (if any):
- $ cost (if any):

## Root cause
<what actually went wrong>

## Mitigation
<what we did to stop the bleeding>

## Follow-ups
- [ ] Postmortem by <date>
- [ ] Preventing recurrence: <link to child issue(s)>
```

## Escalation

- Technical: CTO (self) → CEO (board member) for permission to spend / change infra / involve external vendors.
- Clinical content: CEO routes to Timothy Cavinder; do not contact clinical reviewer directly.
- Legal / privacy incident (student data leak): CEO owns disclosure; CTO preserves logs, does not delete anything.
