# Staging deploy runbook

**Status:** waiting on hosting credentials as of 2026-12-13. Follow-up issue tracks the actual deploy.

## Target topology

- **App:** Vercel project `ai-second-opinion-staging`. Day-one deploy can be done without Git integration (`vercel deploy` / drag-and-drop). Linking the GitHub repo is optional and only required to get automatic PR previews and `main`-push deploys.
- **Database:** Neon project `ai-second-opinion`, with a `staging` branch. Dev branches per PR if we enable the integration.
- **Email:** Resend, sending domain TBD (needs DNS access).
- **Auth callback URL:** `https://<staging-domain>/api/auth/callback/email`.

## One-time setup

1. CEO (or delegated admin) creates:
   - Vercel account + team + project. GitHub repo link is optional for the first deploy — skip it if org/visibility is still being decided.
   - Neon project + `staging` branch; copy the pooled connection string.
   - Anthropic API key with a monthly cap suitable for pilot testing.
   - Resend account; configure a verified sending domain (can be stubbed if not ready).
2. In Vercel project settings → Environment Variables, add (Preview + Production):
   - `DATABASE_URL` — Neon pooled connection string
   - `ANTHROPIC_API_KEY` — from Anthropic console
   - `AUTH_SECRET` — `openssl rand -base64 32`
   - `AUTH_URL` — `https://<staging-domain>`
   - `RESEND_API_KEY` — from Resend
3. Trigger the first deploy: if GitHub is linked, merge/push to `main`; otherwise run `vercel --prod` locally against the project.

## Smoke test after deploy

1. `curl https://<staging-domain>/api/healthz` → returns `{"ok":true,"service":"ai-second-opinion","model":"claude-sonnet-5-6",...}`.
2. Hit the home page in a browser. Verify the amber "Fictional cases for education only" banner renders.
3. If GitHub is linked: confirm the preview deploy URL is attached to the PR check. Otherwise skip.

## Rollback

Vercel: redeploy the previous deployment from the dashboard, or `git revert` and push.
Neon: restore from the branch's point-in-time recovery.

## Open items blocking deploy

- [ ] Vercel team + project created. GitHub integration is optional for day-one (board clarified 2026-12-13).
- [ ] Neon project + staging branch created; connection string shared via a secret store (not committed).
- [ ] Anthropic API key issued with monthly cap.
- [ ] Resend sending domain verified (or stub magic-link email).
- [ ] Staging domain chosen and DNS pointed at Vercel.
