# 10 — Architecture and services

## Folder layout (suggested)

```
src/
  app/                 Next.js routes: (learner), parent/, admin/, api/
  components/          UI components (chat, sidebar, side panel, forms)
  lib/
    ai/
      gateway.ts       The ONLY place that calls AI providers
      providers/       anthropic.ts (Milestone 1); others later
      prompts/         versioned prompt files
    tutor/             engine: classify, grade, decideHelp, leakGuard, mastery
    auth/              session helpers, role checks
    switches/          isEnabled(), admin updates with audit
    db/                typed Supabase queries
  i18n/                translation files (en first)
supabase/migrations/   SQL migrations
eval/                  scenarios and runner
tests/                 unit and e2e tests
```

## Model Gateway

```ts
type Task = 'tutor' | 'classify_grade' | 'solve' | 'leak_guard' | 'extract' | 'generate_problem' | 'understanding_check';

interface GenerateRequest {
  task: Task;
  learnerId?: string;
  system: string;
  messages: { role: 'user' | 'assistant'; content: string | ContentPart[] }[];
  jsonSchema?: ZodSchema;     // for structured tasks
  maxTokens: number;
  audience?: 'child_10_12' | 'teen_13_17' | 'adult';
  country?: string;
}

interface GenerateResult { text: string; json?: unknown; provider: string; model: string;
  inputTokens: number; outputTokens: number; estCostUsd: number; latencyMs: number; }
```

- Routing table in config: task → provider + model (from env vars such as `MODEL_TUTOR`, `MODEL_CLASSIFY_GRADE`).
- Before any call, the gateway checks `app.tutoring` and the provider switch; if off, it returns a safe "not available" result without calling the provider.
- Fallback only to a provider marked approved for the learner's audience and country; if none, fail safely with a clear message.
- Every call writes a `model_calls` row (cost tracking).
- No tutoring text reaches the browser before the leak guard approves it. The full reply is generated, checked, and only then sent (it may be revealed progressively on screen after approval).
- **Budgets** (from `docs/04`): message ≤ 5 calls; upload extraction ≤ 2 calls per file; exercise preparation ≤ 3 calls; question generation ≤ 2 calls per batch. The gateway enforces them per budget key (`submission_id`, upload id, exercise id) and refuses calls beyond the limit. No background task may make calls outside these budgets.

### Provider data-handling record

Before a provider is approved for a task, record here: provider, task, audiences allowed, countries allowed, data retention setting used, zero-data-retention status, training-on-data terms, date reviewed, reviewer.

| Provider | Task | Audiences | Countries | Retention / ZDR | No training on data | Reviewed |
| --- | --- | --- | --- | --- | --- | --- |
| Anthropic | all Milestone 1 tasks | adult (testers) | US | to be filled from the account settings and terms | to be confirmed | — |

## Services

| Need | Service | Env vars |
| --- | --- | --- |
| Hosting | Vercel | (Vercel project settings) |
| Database, auth, storage | Supabase | `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (server only) |
| AI | Anthropic API | `ANTHROPIC_API_KEY`, `MODEL_TUTOR`, `MODEL_CLASSIFY_GRADE`, `MODEL_SOLVE`, `MODEL_GUARD`, `MODEL_EXTRACT` |
| Email | A transactional email service (Resend, Postmark or Supabase SMTP) | `EMAIL_API_KEY`, `EMAIL_FROM` |
| Error monitoring | Sentry (scrub chat text and images) | `SENTRY_DSN` |

## Time limits and background work

- **Never hold a database transaction across AI calls.** Exercises are claimed with a short lease (`docs/04`), and each write is a short transaction.
- **Learner message route:** set an explicit maximum duration for the route (Next.js `maxDuration`) that fits the Vercel plan in use; check the plan's limit before choosing. Give each provider call its own timeout (for example 20 seconds) so the five-call budget fits inside the route limit. A timed-out call counts toward the budget; if the route would run out of time, stop and take the failure path (`system_error`, fallback T11).
- **Long work runs as background jobs** (`jobs` table): course extraction, exercise preparation (solve and self-check), question generation, mastery-item preparation and scheduled file deletion. Use a job runner that suits the hosting (for example Vercel Cron plus a queue, Supabase scheduled functions, or a hosted queue service). Jobs retry at most 3 times, keep their own call budgets, and never log personal content.
- The browser polls job status (or subscribes to changes) and shows progress text such as "Reading your course…".

## Write path

Browser → Next.js server route → check session, role, parent link, feature switches → validate input (Zod) → apply the rule (tutor engine, permissions) → write with the service-role client → return only the fields the user may see. The browser's Supabase client is used for sign-in and for reading its own allowed rows, never for writes.

## Security checklist (before any real learner)

- No INSERT, UPDATE or DELETE rights for `anon` or `authenticated` on any table; tests prove a learner cannot write attempts, exercises, evidence, consents, parent links or roles, and cannot read `exercise_solutions`.
- RLS select policies on every table, with tests.
- Service-role key only in server code.
- Rate limits on sign-up, sign-in, uploads and tutor messages.
- Upload checks: file type, size limit, malware-safe handling, private storage buckets with signed URLs.
- No personal data in URLs or logs.
- Dependency audit clean.
- Independent review by an experienced engineer, and legal review of consent, terms and retention (blueprint section 12 review gate).
