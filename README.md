# AI Second Opinion

Trains health-professions students to evaluate AI-generated clinical recommendations. Target: Spring 2027 pilot with 10–15 students in an upper-level healthcare IT course.

**Fictional cases for education only. Not for clinical use.**

## Stack

See [docs/stack-decision.md](./docs/stack-decision.md) for the full rationale. Short version: Next.js 15 + TypeScript + Postgres (Drizzle) + Anthropic Claude (`@anthropic-ai/sdk`) + Auth.js magic link + Tailwind + shadcn/ui, deployed on Vercel + Neon.

The Claude model name lives in one place: [`config/model.ts`](./config/model.ts).

## Quickstart (new agent, cold clone)

Requirements: Node 20+, npm, a Postgres you can reach via `DATABASE_URL`.

```bash
git clone <repo-url> && cd ai-second-opinion
cp .env.example .env.local   # fill in what you need; see below
make dev                     # or: npm install && npm run dev
```

Open <http://localhost:3000>. Hit <http://localhost:3000/api/healthz> for a JSON health check.

## Environment

See [.env.example](./.env.example) for the full list. The app will boot with none of these set — you'll see the hello-world page and a healthz response — but any feature that calls the database, Anthropic, Auth.js, or Resend will throw a clear error until the corresponding variable is set.

| Variable | Needed for | How to get it |
|---|---|---|
| `DATABASE_URL` | Everything that persists | `docker run --name ais-pg -e POSTGRES_PASSWORD=dev -p 5432:5432 -d postgres:16`, or a [Neon](https://neon.tech) dev branch |
| `ANTHROPIC_API_KEY` | LLM features | <https://console.anthropic.com> — server only, never commit |
| `AUTH_SECRET` | Magic link sessions | `openssl rand -base64 32` |
| `AUTH_URL` | Magic link callbacks | `http://localhost:3000` locally |
| `RESEND_API_KEY` | Sending magic links | <https://resend.com> |

## Make targets

```bash
make dev        # install deps if needed, then run next dev
make install    # npm install
make lint       # eslint
make format     # prettier --write
make typecheck  # tsc --noEmit
make test       # vitest run
make build      # next build (prod)
make check      # lint + typecheck + test + build — run this before pushing
make db-generate  # drizzle-kit generate — run after schema changes
make db-migrate   # drizzle-kit migrate — apply pending migrations
make clean      # rm -rf .next dist node_modules/.cache
```

Everything is also available as an `npm run <script>` — see [package.json](./package.json).

## Project layout

```
config/           # single-source-of-truth config (model name, …)
docs/             # written decisions and ADRs
drizzle/          # generated SQL migrations (checked in)
src/
  app/            # Next.js App Router pages and API routes
    api/
      healthz/    # hello-world health endpoint
  db/
    schema/       # Drizzle table definitions (filled in by AIS-3)
    client.ts     # lazy Postgres client singleton
  lib/
    server/       # server-only utilities (Anthropic client, etc.)
  env.ts          # Zod-validated env; never import process.env directly
.github/workflows/ci.yml  # install + lint + typecheck + build on every PR
```

## Safety rules enforced in the codebase

- `src/lib/server/*` and `src/db/*` import `"server-only"` so Next.js refuses to bundle them into the browser.
- The Anthropic client and DB client are lazy — missing env vars fail at feature use, not at boot, so the hello-world page keeps working for new contributors.
- Every LLM call site imports `CLAUDE_MODEL` from `config/model.ts`. No model names hard-coded elsewhere.
- No PHI, no student PII sent to the model (attempt IDs only — enforced by review and by [TODO: AIS-5] lint rule).
- A visible "Fictional cases for education only" banner is in `src/app/layout.tsx` and renders on every page.

## CI

[`.github/workflows/ci.yml`](./.github/workflows/ci.yml) runs install + lint + typecheck + build on every pull request. Green CI is required before merge.

## Deploy

Staging deploy runbook: [docs/deploy.md](./docs/deploy.md). As of 2026-12-13 we are waiting on Vercel + Neon credentials (CEO owns provisioning); see follow-up issue linked from AIS-2.

## Related issues

- `AIS-2` — this bootstrap.
- `AIS-3` — case + attempt schema (next up).
- `AIS-4` — magic-link auth + role model.
