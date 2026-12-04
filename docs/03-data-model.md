# 03 — Data model (Milestone 1)

Starting point for the Supabase migration. Adjust names if needed, but keep the relationships, constraints and security model.

## Security model (read this first)

1. **The browser never writes to the database directly.** Every insert, update and delete goes through a Next.js server route that checks the signed-in user, role, links, ownership of every referenced id and feature switches, validates input with Zod, applies the rule, then writes with the service-role key.
2. **The browser reads only through RLS-protected selects** of its own allowed rows. No table grants INSERT, UPDATE or DELETE to `anon` or `authenticated`.
3. **Secrets never sit in readable rows.** Solutions live in `exercise_solutions`; usernames-to-login mappings live in `learner_logins`; neither has any browser access.
4. Roles, parent links, consents, attempts, exercise state, evidence, tester access and protected profile fields are server-written only. Postgres RLS works per row, not per column, so protected fields rely on rule 1.

```sql
-- After creating tables:
-- revoke insert, update, delete on all tables in schema public from anon, authenticated;

create table organizations (            -- schools, Milestone 3; unused in Milestone 1
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table accounts (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('parent','learner','platform_admin')),
  display_name text not null,
  login_kind text not null default 'email' check (login_kind in ('email','parent_managed')),
  is_synthetic boolean not null default false,   -- true only for automated-test accounts
  created_at timestamptz not null default now()
);

-- Private-testing access (Milestone 1). Server-only.
create table tester_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,      -- store a hash, never the raw token
  invited_by uuid not null references accounts(id),
  expires_at timestamptz not null,
  used_by uuid references accounts(id),
  used_at timestamptz,
  created_at timestamptz not null default now()
);

create table approved_testers (
  account_id uuid primary key references accounts(id) on delete cascade,
  approved_by uuid not null references accounts(id),
  approved_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table learner_profiles (
  learner_id uuid primary key references accounts(id) on delete cascade,
  organization_id uuid references organizations(id),
  birth_date date not null,
  audience text not null check (audience in ('child_10_12','teen_13_17','adult')),
  country text not null,
  curriculum text,
  level text,
  subjects text[] not null default '{}',
  language text not null default 'en',
  learning_objective text,
  status text not null default 'active' check (status in ('active','paused','deleted'))
);

-- Parent-managed usernames. Server-only: no RLS policies, never exposed to the browser.
create table learner_logins (
  learner_id uuid primary key references accounts(id) on delete cascade,
  username_normalized text not null unique,   -- see rules in docs/05
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  managed_by_parent uuid not null references accounts(id),
  created_at timestamptz not null default now(),
  password_reset_at timestamptz
);

create table parent_links (
  parent_id uuid references accounts(id) on delete cascade,
  learner_id uuid references accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, learner_id)
);

create table consents (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references accounts(id) on delete cascade,
  given_by uuid not null references accounts(id),   -- from the server session, never from input
  kind text not null check (kind in ('parent_permission','verified_parental_consent','responsibility_agreement','adult_terms','privacy_notice')),
  method text,
  text_version text not null,
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create table courses (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references accounts(id) on delete cascade,
  organization_id uuid references organizations(id),
  subject text not null,
  title text not null,
  created_at timestamptz not null default now()
);

create table course_uploads (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  storage_path text,                     -- null once the original file is deleted
  file_deleted_at timestamptz,
  extracted_text text,                   -- redacted text; deleted separately (see retention)
  extracted_text_deleted_at timestamptz,
  clarity text not null default 'pending' check (clarity in ('pending','clear','needs_clarification','clarified')),
  privacy_flagged boolean not null default false,
  file_delete_after timestamptz not null, -- created_at + 90 days, or sooner (see docs/05)
  created_at timestamptz not null default now()
);

create table sessions (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references accounts(id) on delete cascade,
  course_id uuid references courses(id) on delete set null,
  mode text not null default 'tutor',
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz,
  active_seconds int not null default 0  -- idle gaps over 5 minutes not counted
);

create table messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references sessions(id) on delete cascade,
  sender text not null check (sender in ('learner','tutor','system')),
  body text not null,                    -- learner text stored after redaction (docs/05)
  exercise_id uuid,
  submission_id uuid,
  created_at timestamptz not null default now()
);

create table exercises (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references accounts(id) on delete cascade,
  course_id uuid references courses(id) on delete set null,
  organization_id uuid references organizations(id),
  purpose text not null default 'practice' check (purpose in ('practice','mastery_check')),  -- set by the server only
  origin_exercise_id uuid references exercises(id),   -- mastery items and guided practice point to the original
  kind text not null check (kind in ('problem','writing','quiz_question')),
  prompt text not null,
  topic text not null,
  state text not null default 'awaiting_attempt'
    check (state in ('awaiting_attempt','in_progress','solved','solution_explained','mastery_pending','mastered','closed')),
  unsuccessful_attempts int not null default 0 check (unsuccessful_attempts between 0 and 7),  -- frozen at 7, never 8
  independent_tries int not null default 0 check (independent_tries between 0 and 2),         -- mastery items only
  mastery_passed boolean,                -- mastery items only: set when closed
  version int not null default 0,        -- optimistic concurrency, incremented on every commit
  processing_submission_id uuid,         -- short lease while a submission is processed (docs/04)
  processing_until timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'writing' or state <> 'solution_explained'),
  check ((processing_submission_id is null) = (processing_until is null)),
  check (kind = 'quiz_question' or purpose = 'mastery_check' or state <> 'closed'),
  check (purpose = 'practice' or (unsuccessful_attempts = 0 and origin_exercise_id is not null)),
  check (purpose = 'mastery_check' or (independent_tries = 0 and mastery_passed is null))
);

-- Server-only. No RLS select policy.
create table exercise_solutions (
  exercise_id uuid primary key references exercises(id) on delete cascade,
  solution text not null,
  method_summary text not null,
  source text not null check (source in ('generated','from_course')),
  confidence text not null check (confidence in ('high','low')),
  self_check_passed boolean not null,
  reviewed_by_human boolean not null default false,
  review_status text not null default 'not_needed' check (review_status in ('not_needed','pending','confirmed','corrected')),
  reviewed_by uuid references accounts(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Every submission, counted or not.
create table attempts (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references exercises(id) on delete cascade,
  submission_id uuid not null,
  content_hash text not null,            -- SHA-256 of the normalized submission
  message_id uuid references messages(id) on delete set null,
  classification text not null check (classification in
    ('meaningful','clarification','prerequisite','empty','random_guess','answer_request','system_error')),
  result text check (result in ('correct','partial','incorrect','not_applicable')),
  increased_counter boolean not null,
  counter_after int,                     -- unsuccessful_attempts after this submission
  difficulty text,
  help_given text,
  outcome text not null default 'processed' check (outcome in ('processed','system_fallback')),
  reply_message_id uuid references messages(id) on delete set null,   -- the approved reply or the stored fallback, returned on retries
  voided boolean not null default false,
  disputed_at timestamptz,
  dispute_outcome text check (dispute_outcome in ('upheld','overturned','uncertain_voided')),
  created_at timestamptz not null default now(),
  unique (exercise_id, submission_id),
  check (outcome = 'processed' or (classification = 'system_error' and increased_counter = false)),
  check (classification <> 'system_error' or (result is null and increased_counter = false)),
  check (classification = 'meaningful' or result is null or result = 'not_applicable')
);

create table mastery_checks (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null unique references exercises(id) on delete cascade,  -- exactly one per original exercise
  explain_back_passed boolean,
  explain_back_tries int not null default 0 check (explain_back_tries between 0 and 2),   -- current round
  explain_back_rounds int not null default 0 check (explain_back_rounds between 0 and 3),
  mastery_items_created int not null default 0 check (mastery_items_created between 0 and 3),
  new_problem_passed boolean,            -- true only from a passed mastery item
  completed_at timestamptz
);

create table learning_evidence (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references accounts(id) on delete cascade,
  topic text not null,
  evidence text not null check (evidence in
    ('needed_substantial_support','completed_with_guidance','explained_independently','explained_after_explanation','applied_to_new_problem','recalled_later')),
  exercise_id uuid references exercises(id) on delete set null,
  created_at timestamptz not null default now()
);

create table safety_events (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid references accounts(id) on delete set null,
  category text not null check (category in ('self_harm','abuse','danger_to_others','other_risk')),
  excerpt text not null,                 -- minimum text needed for review
  status text not null default 'open' check (status in ('open','reviewing','closed')),
  reviewer_id uuid references accounts(id),
  parent_contacted boolean not null default false,
  reviewer_notes text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

create table platform_settings (
  key text primary key,                  -- 'min_age_live'
  value jsonb not null,
  updated_by uuid references accounts(id),
  updated_at timestamptz not null default now()
);

create table feature_switches (
  key text primary key,
  enabled boolean not null,
  scope jsonb not null default '{}',
  is_sensitive boolean not null default false,
  updated_by uuid references accounts(id),
  updated_at timestamptz not null default now()
);

create table audit_log (
  id bigserial primary key,
  actor_id uuid references accounts(id),
  action text not null,
  target text,
  details jsonb not null default '{}',
  reason text,
  created_at timestamptz not null default now()
);

create table model_calls (
  id bigserial primary key,
  learner_id uuid references accounts(id) on delete set null,
  submission_id uuid,                    -- set for calls triggered by a learner message
  budget text not null check (budget in ('message','upload','exercise_prep','question_generation','dispute','evaluation')),
  job_id uuid,                           -- set for calls made by a background job
  task text not null,
  provider text not null,
  model text not null,
  input_tokens int,
  output_tokens int,
  est_cost_usd numeric(10,5),
  latency_ms int,
  ok boolean not null,
  created_at timestamptz not null default now()
);

-- Background jobs: extraction, solving, question generation, mastery-item preparation. Server-only.
create table jobs (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid references accounts(id) on delete cascade,
  kind text not null check (kind in ('extract','prepare_exercise','generate_questions','prepare_mastery_item','delete_files')),
  target_id uuid,                        -- upload, course or exercise id
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts int not null default 0 check (attempts between 0 and 3),
  error_code text,                       -- never personal content
  run_after timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table rate_limits (               -- or an equivalent store such as Redis
  key text primary key,                  -- e.g. 'login:ip:<hash>', 'login:user:<hash>'
  window_start timestamptz not null,
  count int not null
);
```

## RLS select policies

| Table | Learner reads | Linked parent reads | Platform admin |
| --- | --- | --- | --- |
| accounts | Own row | Own and linked learners | Server route |
| learner_profiles | Own | Linked learners | Server route |
| parent_links, consents | Own | Own and linked learners | Server route |
| courses, course_uploads, messages | Own | **No** | No |
| sessions | Own | Times only, through a view without content | No |
| exercises, attempts, mastery_checks, learning_evidence | Own | Linked learners | No |
| exercise_solutions, learner_logins, tester_invitations, approved_testers, rate_limits | **No** | **No** | Server only (answer-key review through an admin route) |
| jobs | Status only, through a view without errors or targets of other learners | No | Server route |
| safety_events | No | No | Admin review screen (server route) |
| platform_settings, feature_switches, audit_log, model_calls | No | No | Server route |

No INSERT, UPDATE or DELETE policies exist for `anon` or `authenticated` on any table.

## Seed data

- `platform_settings`: `min_age_live = 13`. (The attempt limit is a code constant, not a setting.)
- `feature_switches`: see `docs/07-feature-switches.md`.
- The founder's `platform_admin` account and its `approved_testers` row: one-time seed script.
- Test fixtures: synthetic parent, teen and child accounts with `is_synthetic = true`, used only by automated tests.

## Retention

See `docs/05-permissions-safety.md`, section "Privacy and data handling".
