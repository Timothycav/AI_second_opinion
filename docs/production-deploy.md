# Production deploy + rollback runbook

Target: the live URL a paying customer loads. Every step here assumes staging is already working — the staging runbook is `docs/deploy.md`.

## Topology

- **App:** Vercel project `ai-second-opinion-prod` (separate from staging). Production domain is set in Vercel → Project → Domains.
- **Database:** Neon project `ai-second-opinion`, branch `main` (production). Separate from the `staging` branch so a bad migration on staging never risks prod rows.
- **Email:** Resend, verified sending domain (NOT `onboarding@resend.dev`). Must be able to send to any `.edu` address.
- **LLM:** Anthropic Claude API. Separate production API key with a dedicated monthly cap and spend alert.
- **Error / log sink:** Vercel's built-in function logs for the first customer. Upgrade to a dedicated log drain (Logtail, Datadog) if volume justifies it.

## Prerequisites

Before the first prod deploy, every item below must be true. If any is not, STOP and file a child issue of AIS-11.

- [ ] CEO has approved production spend (Anthropic monthly cap + Vercel Pro + Neon Scale, if applicable).
- [ ] Clinical reviewer (Timothy Cavinder) has signed off all 7 seed cases with `review_status: published`.
- [ ] QA launch checklist (`docs/qa-launch-checklist.md`) is 100% green.
- [ ] Automated acceptance matrix (`src/acceptance-matrix.test.ts`) is green on `main`.
- [ ] Production Vercel + Neon projects exist. Project IDs captured in a CEO-owned secret store.
- [ ] Staging has been running for at least 48 hours without a P1 incident.

## One-time setup

### 1. Neon production branch

```bash
# From the Neon console or CLI; branch off from a known-good state.
neon branches create --project-id <prod> --name main --parent main
```

- Enable point-in-time recovery (PITR) with a 7-day window. Minimum for a research product that stores student attempts.
- Create a least-privilege role `app_rw` with `CONNECT`, `USAGE`, and table-level `SELECT`/`INSERT`/`UPDATE` on the app schema. Superuser is never used from the app.
- Copy the pooled connection string into Vercel.

### 2. Vercel production project

- Create a separate project — do NOT reuse staging. We want the prod domain and env vars to be isolated.
- Link the GitHub repo. Production branch = `main`. Preview branches = all others (auto-deploy on PRs is OK — PRs do NOT get prod env vars).
- Protection: leave Vercel Password Protection OFF on the production URL. Keep it ON for all preview URLs.
- Add the custom domain. Verify SSL issues (Let's Encrypt via Vercel) complete before announcing the URL.

### 3. Production environment variables

Add each variable at Vercel → Project → Settings → Environment Variables, Environment = **Production** only.

| Variable | Value | Notes |
|---|---|---|
| `DATABASE_URL` | Neon pooled string (`-pooler` host) | NEVER the direct connection — pool exhaustion is the #1 cause of outages on serverless. |
| `ANTHROPIC_API_KEY` | New prod key (NOT the staging key) | Separate key so revoking staging doesn't take prod down. |
| `AUTH_SECRET` | `openssl rand -base64 32` | Different from staging — different signing key per env. |
| `AUTH_URL` | `https://<prod-domain>` | Must match the deployed URL exactly; magic-link emails use this. |
| `RESEND_API_KEY` | Prod Resend key | Separate project in Resend → separate deliverability stats. |
| `EMAIL_FROM` | `AI Second Opinion <no-reply@<verified-domain>>` | Must be on a verified sending domain, not `resend.dev`. |
| `FACULTY_EMAILS` | Comma-separated allowlist | Starts with the first paying customer's faculty emails + Timothy. |

Do NOT copy any value directly between the staging and production projects. Treat each env as an independent trust boundary.

### 4. Database schema

```bash
# Local, with the PROD DATABASE_URL in an isolated env — do NOT use .env.local.
DATABASE_URL=<prod-pooled-string> npx drizzle-kit migrate
```

Confirm the migration ran:

```bash
DATABASE_URL=<prod-pooled-string> psql -c "select name, created_at from drizzle.__drizzle_migrations order by created_at desc limit 5"
```

### 5. Seed data

```bash
# 7 seed cases, all with review_status = published, author + clinical_reviewer filled in.
DATABASE_URL=<prod-pooled-string> node scripts/seed-case.mjs path/to/case-01.json
# ...repeat for each of the 7 cases
```

Verify:

```sql
select slug, review_status, clinical_reviewer from cases order by slug;
-- all 7 rows must show review_status = 'published' and a non-null clinical_reviewer
```

## First production deploy

1. On `main`, confirm CI is green and the acceptance matrix passes locally.
2. Push the Vercel deploy. If GitHub integration is on, this is `git push` to `main`. Otherwise `vercel --prod` from the repo root.
3. Wait for the Vercel deployment to go to "Ready".
4. Run the post-deploy smoke:

```bash
PROD_URL=https://<prod-domain>

curl -sS "$PROD_URL/api/healthz" | tee /tmp/healthz.json
# expect: {"ok":true,"service":"ai-second-opinion","model":"claude-sonnet-5-6","db":{"ok":true,...}}

# Magic-link login path works end-to-end from a real email address.
# Faculty + student flows both reachable from the home page.
```

5. Open the site on a phone. Fictional-cases banner visible on every page. Log in. Complete one case.
6. Announce the URL only after step 5 is green.

## Rollback

Rollback is cheap because:
- Vercel keeps every deployment and can promote a previous one in ~30 seconds.
- Neon PITR can restore the prod branch to any second within the retention window.

### Code-only rollback (99% of cases)

```
Vercel dashboard → Project → Deployments → pick last-known-good → Promote to Production.
```

This takes 10–60 seconds and is reversible. No DB change.

### Data rollback (a bad migration or a corrupting write)

1. STOP new writes: set the app to read-only by flipping a feature flag (TODO: add `READ_ONLY_MODE` env var in the first incident) or by scaling the Vercel deployment to 0 (Vercel → Project → Settings → Scaling).
2. In Neon, open the prod branch → Restore → pick a timestamp from just before the bad event.
3. Verify with a few targeted `SELECT`s against the restored branch.
4. Promote the restored branch to the primary (Neon does this in-place).
5. Re-enable writes.

Document every data rollback in a postmortem (`docs/postmortems/YYYY-MM-DD.md`) within 48 hours.

## Backups

- Neon PITR is the primary recovery mechanism — it covers "undo any accidental write within 7 days".
- Nightly logical backup: run `pg_dump` against the prod branch once a day from a GitHub Action (TODO: file as follow-up when we have a cronable runner). Store in a private bucket with 30-day retention.
- Encryption: Neon and the backup bucket must both be at-rest encrypted. Confirm in the respective consoles.

## Monitoring

Minimum for launch week:

- Vercel → Project → Analytics tab open on a dashboard during business hours.
- Anthropic console → Usage tab checked daily; alert if daily spend exceeds $10.
- Neon → Monitoring → active-connections chart; alert if sustained > 80% of pool.
- Resend → delivery dashboard checked daily; alert on any bounce rate > 5%.

Upgrade path once we have more than one paying customer: wire the three consoles into a single status page (Statuspage, Betterstack, …) and a Slack webhook. Not required for launch.

## Access

- Vercel: CEO + CTO have Admin. No contractors on the production project.
- Neon: CEO owns the org; CTO is a member. Rotate API tokens quarterly.
- Anthropic: CEO owns billing; CTO has a scoped API key. Rotate on CTO offboarding.
- Resend: CEO owns the account; CTO has a scoped API key.

If any of the above changes, update this file in the same PR.
