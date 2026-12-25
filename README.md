# HireMind AI

Week 1 foundation for the HireMind AI recruiting platform (JavaScript).

## Stack

- **Framework:** Next.js 16 (App Router), JavaScript, Tailwind CSS v4, shadcn/ui
- **Database:** PostgreSQL 17 with `pgvector` and Prisma 6
- **Auth:** Better Auth (self-hosted default; swappable to Clerk)
- **Forms & Validation:** React Hook Form + Zod
- **Queue & Cache:** Redis 7 + BullMQ
- **Storage:** S3-compatible client (AWS S3 or Cloudflare R2)
- **AI & Email:** OpenAI, Resend
- **Payments:** Stripe (test mode default; adapter-ready for Razorpay)
- **Observability:** Sentry, OpenTelemetry (`@vercel/otel`), Pino structured logging
- **Testing & CI:** Vitest, Playwright, ESLint, Prettier, GitHub Actions

## Folder Structure

```text
src/
  app/                 # App Router pages, layouts, and API route handlers (.js / .jsx)
  components/
    ui/                # shadcn/ui primitives
    shared/            # Cross-feature UI components
  features/            # Feature modules (auth, jobs, candidates, resumes, interviews, billing)
  hooks/               # Shared React hooks
  lib/                 # Shared clients (db, redis, queue, storage, openai, email, payments, logger, api-response, env)
  worker/              # Standalone BullMQ worker entrypoint
prisma/                # Prisma schema (with pgvector extension)
docker/                # Local Postgres bootstrap SQL
tests/
  unit/                # Vitest unit tests
  e2e/                 # Playwright E2E tests
```

## Local Setup

1. Copy `.env.example` to `.env` and fill in values (leave optional third-party keys blank until ready).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Start PostgreSQL (`pgvector`) and Redis:
   ```bash
   npm run docker:up
   ```
4. Generate Prisma client and run migrations (includes initial Better Auth tables):
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
   To regenerate Better Auth schema later (handles `server-only` imports in `src/lib/auth.js` and `src/lib/db.js`):
   ```bash
   # macOS/Linux
   NODE_OPTIONS=--conditions=react-server npx @better-auth/cli generate
   # PowerShell
   $env:NODE_OPTIONS="--conditions=react-server"; npx @better-auth/cli generate
   ```
5. Start the app (and optionally the BullMQ worker in another terminal):
   ```bash
   npm run dev
   npm run worker
   ```

## API Conventions

- **Errors:** `{ "error": { "code": "...", "message": "...", "details"?: ..., "requestId": "..." } }`
- **Cursor pagination:** `{ "data": [...], "pageInfo": { "nextCursor": "...|null", "hasMore": boolean, "limit": number } }`
- **Offset pagination:** `{ "data": [...], "meta": { "page": number, "pageSize": number, "total": number, "totalPages": number } }`
- **Logging:** Structured JSON via Pino (`src/lib/logger.js`) with automatic `traceId`/`spanId` and secret redaction.

## Scripts

- `npm run dev` — Start Next.js dev server
- `npm run build` — Production build
- `npm run lint` — ESLint
- `npm run format` / `npm run format:check` — Prettier
- `npm run test` — Vitest unit tests
- `npm run test:e2e` — Playwright E2E tests
- `npm run worker` — Start BullMQ worker process
- `npm run docker:up` / `npm run docker:down` — Local Postgres & Redis
