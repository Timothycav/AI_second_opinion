# Stack decision — AI Second Opinion MVP

**Status:** adopted, 2026-12-13 (CTO).
**Scope:** foundation for the Spring 2027 pilot (10–15 students, upper-level healthcare IT course). Trade-offs are tuned for a two–three person team shipping a production-quality MVP, not for scale.

## Defaults from AIS-2

| Default | Decision | Why |
|---|---|---|
| Web app (laptop + phone) | **Confirmed** | Pilot audience is health-professions students; a responsive web app ships to both without an app store. Installable PWA later if needed. |
| Postgres | **Confirmed** | Case bank, attempts, rubric scores, and faculty dashboards are relational. JSONB covers semi-structured case payloads without a second store. |
| Server-side LLM calls only | **Confirmed** | Required by our safety posture. Anthropic API key stays server-side; browser only sees attempt IDs. |
| Magic-link auth later | **Confirmed for pilot**, scaffolded now | Low friction for students; swap in university SSO (SAML/OIDC) before a second cohort without changing the identity model. |

## Stack

| Layer | Choice | Reason |
|---|---|---|
| Language | **TypeScript 5.x** | One language across UI, server, and schema. Catches shape mismatches before they hit students. |
| Framework | **Next.js 15 (App Router)** | One codebase for UI + server routes. Server actions keep LLM calls off the client. First-class streaming for chat. Vercel-friendly but not locked in. |
| UI | **React 19 + Tailwind CSS v4 + shadcn/ui** | shadcn is copy-in components (accessible, themeable) — no runtime dependency to version-pin. Tailwind keeps CSS small and consistent. |
| ORM / migrations | **Drizzle ORM + drizzle-kit** | Schema is TypeScript; migrations are SQL files reviewable in PRs. Lighter than Prisma's generated client and faster in serverless. |
| Database | **PostgreSQL 16** | Local: any reachable Postgres via `DATABASE_URL` (docker, Postgres.app, or a Neon dev branch). Staging/prod: Neon (serverless, branching on PR). |
| Auth | **Hand-rolled magic-link (HMAC-signed session cookie + Postgres sessions table)** | Simpler surface for a security-sensitive feature; rate limiting lives in our own route; no adapter upgrades to track. Auth.js v5 remains the fallback if we need OIDC/SAML before building our own IdP flow. See [AIS-4](../README.md) for the implementation. |
| Email | **Resend** | Simple API, generous dev tier. Needed for magic links and faculty invites. |
| LLM SDK | **`@anthropic-ai/sdk`** | Official SDK, streaming, tool use, prompt caching. Model name lives in `config/model.ts` — see below. |
| Validation | **Zod** | Runtime validation at every boundary (form input, API input, LLM JSON output, env vars). |
| Testing | **Vitest** (unit/integration) + **Playwright** (E2E, deferred until first flow lands) | Vitest is fast and ESM-native. Playwright is the tool QA will drive adversarial testing through. |
| Lint / format | **ESLint 9 (flat config) + Prettier 3** | Standard. Enforced in CI. |
| Package manager | **npm** | Present in the environment; no extra install step for new contributors. Reconsider if install times hurt. |
| CI | **GitHub Actions** | Install + lint + typecheck + build on every PR. |
| Hosting (app) | **Vercel** (recommended) | Zero-config for Next.js, preview deploys per PR, env var management. Alternate: Fly.io if we need long-lived processes. |
| Hosting (db) | **Neon** (recommended) | Serverless Postgres, per-PR branches, generous free tier. Alternate: Supabase if we want their auth/storage later. |
| Secrets | **.env.local (dev), Vercel env (staging/prod)** | No secrets in the repo. `.env.example` lists every required variable. |
| Observability | **Vercel logs + Sentry (added when we have >1 real user)** | Start simple; wire Sentry before pilot. |

## Model configuration — single source of truth

The Claude model name lives in **`config/model.ts`**. All call sites import `CLAUDE_MODEL` from this file. Changing models is a one-line diff.

Default: `claude-sonnet-5-6` — strong reasoning for rubric feedback, fast enough for follow-up chat, cheap enough for a pilot. We will upgrade to `claude-opus-5-6` for faculty-facing rubric grading if evaluation shows Sonnet underscores on nuance; `config/model.ts` leaves room for per-call-site overrides.

## What we are explicitly not doing yet

- **No background job queue.** Case LLM calls happen inline on a request; latency is acceptable for a chat/feedback UX. Revisit if we need batch grading.
- **No microservices.** One Next.js app, one Postgres database.
- **No separate mobile app.** Responsive web only for the pilot.
- **No feature flag service.** Env-based toggles are enough at pilot scale.
- **No analytics vendor.** Faculty dashboard is the only metrics surface for now.

## Guardrails this stack enforces

- Anthropic API key is a server-only env var. Any `process.env.ANTHROPIC_API_KEY` import outside `src/lib/server/` fails lint (custom rule to add in AIS-5).
- `src/app/api/**` runs on the Node.js runtime (not Edge) so the Anthropic SDK and Drizzle work without polyfills.
- All LLM outputs that must be structured (rubric feedback) go through Zod parsing with a single retry on malformed JSON.
- Attempt IDs — never student names/emails — are the only user-linked identifiers sent to the LLM.

## Open questions tracked as follow-up issues

- Staging deploy credentials (Vercel + Neon). Blocks the "deployed to staging" sub-deliverable of AIS-2 until CEO provisions.
- SSO target institution — affects whether we add Auth.js's SAML provider or a dedicated OIDC flow behind the existing session layer. Needed before the second cohort, not the pilot.
- Email sender domain for Resend. Needs DNS access.
