-- AURÈLE Milestone 1: initial schema (docs/03-data-model.md).
--
-- Security model (CLAUDE.md rule 5):
--   * The browser never writes. No table grants INSERT, UPDATE, DELETE or
--     TRUNCATE to anon or authenticated. All writes go through server routes
--     that use the service-role key after checking permissions.
--   * Every table has Row Level Security enabled. Browser reads are SELECT
--     policies for `authenticated` only; anon reads nothing.
--   * Secrets (exercise_solutions, learner_logins, tester invitations, ...)
--     have no SELECT grant and no policy at all.
--
-- The attempt limit is 7 (ATTEMPT_LIMIT in src/lib/tutor/constants.ts). It is
-- a code constant plus the check constraints below, never a setting.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.organizations (            -- schools, Milestone 3; unused in Milestone 1
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_at timestamptz not null default now()
);

create table public.accounts (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('parent','learner','platform_admin')),
  display_name text not null check (length(display_name) between 1 and 80),
  login_kind text not null default 'email' check (login_kind in ('email','parent_managed')),
  is_synthetic boolean not null default false,   -- true only for automated-test accounts
  created_at timestamptz not null default now()
);

-- Private-testing access (Milestone 1). Server-only.
create table public.tester_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  token_hash text not null unique,               -- a hash, never the raw token
  invited_by uuid not null references public.accounts(id),
  expires_at timestamptz not null,
  used_by uuid references public.accounts(id),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check ((used_by is null) = (used_at is null))
);

create table public.approved_testers (
  account_id uuid primary key references public.accounts(id) on delete cascade,
  approved_by uuid not null references public.accounts(id),
  approved_at timestamptz not null default now(),
  revoked_at timestamptz
);

create table public.learner_profiles (
  learner_id uuid primary key references public.accounts(id) on delete cascade,
  organization_id uuid references public.organizations(id),
  birth_date date not null,
  audience text not null check (audience in ('child_10_12','teen_13_17','adult')),
  country text not null check (country ~ '^[A-Z]{2}$'),          -- ISO 3166-1 alpha-2
  curriculum text,
  level text,
  subjects text[] not null default '{}',
  language text not null default 'en' check (language ~ '^[a-z]{2,3}(-[A-Z]{2})?$'),
  learning_objective text,
  status text not null default 'active' check (status in ('active','paused','deleted'))
);

-- Parent-managed usernames. Server-only: no grants, no policies.
create table public.learner_logins (
  learner_id uuid primary key references public.accounts(id) on delete cascade,
  username_normalized text not null unique
    check (username_normalized ~ '^[a-z][a-z0-9_]{3,19}$'),       -- docs/05: 4–20 chars, starts with a letter
  auth_user_id uuid not null unique references auth.users(id) on delete cascade,
  managed_by_parent uuid not null references public.accounts(id),
  created_at timestamptz not null default now(),
  password_reset_at timestamptz
);

create table public.parent_links (
  parent_id uuid references public.accounts(id) on delete cascade,
  learner_id uuid references public.accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (parent_id, learner_id),
  check (parent_id <> learner_id)
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.accounts(id) on delete cascade,
  given_by uuid not null references public.accounts(id),          -- from the server session, never from input
  kind text not null check (kind in ('parent_permission','verified_parental_consent','responsibility_agreement','adult_terms','privacy_notice')),
  method text,
  text_version text not null,
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz
);

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.accounts(id) on delete cascade,
  organization_id uuid references public.organizations(id),
  subject text not null,
  title text not null,
  created_at timestamptz not null default now()
);

create table public.course_uploads (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  storage_path text,                              -- null once the original file is deleted
  file_deleted_at timestamptz,
  extracted_text text,                            -- redacted text; deleted separately
  extracted_text_deleted_at timestamptz,
  clarity text not null default 'pending' check (clarity in ('pending','clear','needs_clarification','clarified')),
  privacy_flagged boolean not null default false,
  file_delete_after timestamptz not null,         -- created_at + 90 days, or sooner (docs/05)
  created_at timestamptz not null default now(),
  check (file_deleted_at is null or storage_path is null),
  check (extracted_text_deleted_at is null or extracted_text is null)
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.accounts(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  mode text not null default 'tutor',
  started_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  ended_at timestamptz,
  active_seconds int not null default 0 check (active_seconds >= 0)   -- idle gaps over 5 minutes not counted
);

create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.accounts(id) on delete cascade,
  course_id uuid references public.courses(id) on delete set null,
  organization_id uuid references public.organizations(id),
  purpose text not null default 'practice' check (purpose in ('practice','mastery_check')),  -- set by the server only
  origin_exercise_id uuid references public.exercises(id),   -- mastery items and guided practice point to the original
  kind text not null check (kind in ('problem','writing','quiz_question')),
  prompt text not null,
  topic text not null,
  state text not null default 'awaiting_attempt'
    check (state in ('awaiting_attempt','in_progress','solved','solution_explained','mastery_pending','mastered','closed')),
  unsuccessful_attempts int not null default 0 check (unsuccessful_attempts between 0 and 7),  -- ATTEMPT_LIMIT; frozen at 7, never 8
  independent_tries int not null default 0 check (independent_tries between 0 and 2),         -- mastery items only
  mastery_passed boolean,                         -- mastery items only: set when closed
  version int not null default 0,                 -- optimistic concurrency, incremented on every commit
  processing_submission_id uuid,                  -- short lease while a submission is processed (docs/04)
  processing_until timestamptz,
  created_at timestamptz not null default now(),
  check (kind <> 'writing' or state <> 'solution_explained'),
  check ((processing_submission_id is null) = (processing_until is null)),
  check (kind = 'quiz_question' or purpose = 'mastery_check' or state <> 'closed'),
  check (purpose = 'practice' or (unsuccessful_attempts = 0 and origin_exercise_id is not null)),
  check (purpose = 'mastery_check' or (independent_tries = 0 and mastery_passed is null)),
  check (origin_exercise_id is null or origin_exercise_id <> id)
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.sessions(id) on delete cascade,
  sender text not null check (sender in ('learner','tutor','system')),
  body text not null,                             -- learner text stored after redaction (docs/05)
  exercise_id uuid references public.exercises(id) on delete set null,
  submission_id uuid,
  created_at timestamptz not null default now()
);

-- Server-only. No grants, no policies: the browser can never read solutions.
create table public.exercise_solutions (
  exercise_id uuid primary key references public.exercises(id) on delete cascade,
  solution text not null,
  method_summary text not null,
  source text not null check (source in ('generated','from_course')),
  confidence text not null check (confidence in ('high','low')),
  self_check_passed boolean not null,
  reviewed_by_human boolean not null default false,
  review_status text not null default 'not_needed' check (review_status in ('not_needed','pending','confirmed','corrected')),
  reviewed_by uuid references public.accounts(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- Every submission, counted or not.
create table public.attempts (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null references public.exercises(id) on delete cascade,
  submission_id uuid not null,
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),   -- SHA-256 of the normalized submission
  message_id uuid references public.messages(id) on delete set null,
  classification text not null check (classification in
    ('meaningful','clarification','prerequisite','empty','random_guess','answer_request','system_error')),
  result text check (result in ('correct','partial','incorrect','not_applicable')),
  increased_counter boolean not null,
  counter_after int check (counter_after between 0 and 7),             -- unsuccessful_attempts after this submission
  difficulty text,
  help_given text,
  outcome text not null default 'processed' check (outcome in ('processed','system_fallback')),
  reply_message_id uuid references public.messages(id) on delete set null,
  voided boolean not null default false,
  disputed_at timestamptz,
  dispute_outcome text check (dispute_outcome in ('upheld','overturned','uncertain_voided')),
  created_at timestamptz not null default now(),
  unique (exercise_id, submission_id),
  check (outcome = 'processed' or (classification = 'system_error' and increased_counter = false)),
  check (classification <> 'system_error' or (result is null and increased_counter = false)),
  check (classification = 'meaningful' or result is null or result = 'not_applicable'),
  check (not increased_counter or (classification = 'meaningful' and result in ('partial','incorrect'))),
  check (dispute_outcome is null or disputed_at is not null)
);

create table public.mastery_checks (
  id uuid primary key default gen_random_uuid(),
  exercise_id uuid not null unique references public.exercises(id) on delete cascade,  -- exactly one per original exercise
  explain_back_passed boolean,
  explain_back_tries int not null default 0 check (explain_back_tries between 0 and 2),   -- current round
  explain_back_rounds int not null default 0 check (explain_back_rounds between 0 and 3),
  mastery_items_created int not null default 0 check (mastery_items_created between 0 and 3),
  new_problem_passed boolean,                     -- true only from a passed mastery item
  completed_at timestamptz
);

create table public.learning_evidence (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid not null references public.accounts(id) on delete cascade,
  topic text not null,
  evidence text not null check (evidence in
    ('needed_substantial_support','completed_with_guidance','explained_independently','explained_after_explanation','applied_to_new_problem','recalled_later')),
  exercise_id uuid references public.exercises(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.safety_events (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid references public.accounts(id) on delete set null,
  category text not null check (category in ('self_harm','abuse','danger_to_others','other_risk')),
  excerpt text not null,                          -- minimum text needed for review
  status text not null default 'open' check (status in ('open','reviewing','closed')),
  reviewer_id uuid references public.accounts(id),
  parent_contacted boolean not null default false,
  reviewer_notes text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

-- Allowed keys are listed explicitly so an attempt limit (or any other
-- unplanned setting) can never be stored here.
create table public.platform_settings (
  key text primary key check (key in ('min_age_live')),
  value jsonb not null,
  updated_by uuid references public.accounts(id),
  updated_at timestamptz not null default now(),
  check (key <> 'min_age_live' or (jsonb_typeof(value) = 'number' and (value::text)::numeric between 10 and 99))
);

create table public.feature_switches (
  key text primary key check (key ~ '^[a-z_]+\.[A-Za-z0-9_.]+$'),
  enabled boolean not null,
  scope jsonb not null default '{}',
  is_sensitive boolean not null default false,
  updated_by uuid references public.accounts(id),
  updated_at timestamptz not null default now(),
  -- Children stay locked until verified parental consent exists (Milestone 2).
  check (key <> 'audience.child_10_12' or enabled = false)
);

create table public.audit_log (
  id bigserial primary key,
  actor_id uuid references public.accounts(id) on delete set null,
  action text not null,
  target text,
  details jsonb not null default '{}',
  reason text,
  created_at timestamptz not null default now()
);

create table public.model_calls (
  id bigserial primary key,
  learner_id uuid references public.accounts(id) on delete set null,
  submission_id uuid,
  budget text not null check (budget in ('message','upload','exercise_prep','question_generation','dispute','evaluation')),
  job_id uuid,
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

-- Background jobs. Server-only; learners see status through my_jobs.
create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  learner_id uuid references public.accounts(id) on delete cascade,
  kind text not null check (kind in ('extract','prepare_exercise','generate_questions','prepare_mastery_item','delete_files')),
  target_id uuid,
  status text not null default 'queued' check (status in ('queued','running','done','failed')),
  attempts int not null default 0 check (attempts between 0 and 3),
  error_code text check (error_code is null or error_code ~ '^[a-z0-9_.]{1,64}$'),   -- codes only, never personal content
  run_after timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.rate_limits (
  key text primary key,                           -- e.g. 'login:ip:<hash>', 'login:user:<hash>'
  window_start timestamptz not null,
  count int not null check (count >= 0)
);

-- ---------------------------------------------------------------------------
-- Indexes for foreign keys and common lookups
-- ---------------------------------------------------------------------------

create index on public.tester_invitations (email);
create index on public.parent_links (learner_id);
create index on public.consents (learner_id);
create index on public.courses (learner_id);
create index on public.course_uploads (course_id);
create index on public.course_uploads (file_delete_after) where storage_path is not null;
create index on public.sessions (learner_id, started_at desc);
create index on public.messages (session_id, created_at);
create index on public.messages (exercise_id);
create index on public.exercises (learner_id, created_at desc);
create index on public.exercises (origin_exercise_id);
create index on public.attempts (exercise_id, created_at);
create index on public.learning_evidence (learner_id, topic);
create index on public.safety_events (status, created_at);
create index on public.audit_log (created_at desc);
create index on public.model_calls (submission_id);
create index on public.model_calls (created_at);
create index on public.jobs (status, run_after);
create index on public.jobs (learner_id);

-- ---------------------------------------------------------------------------
-- Privileges: nothing for browser roles except the SELECTs granted below.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Row Level Security on every table.
alter table public.organizations       enable row level security;
alter table public.accounts            enable row level security;
alter table public.tester_invitations  enable row level security;
alter table public.approved_testers    enable row level security;
alter table public.learner_profiles    enable row level security;
alter table public.learner_logins      enable row level security;
alter table public.parent_links        enable row level security;
alter table public.consents            enable row level security;
alter table public.courses             enable row level security;
alter table public.course_uploads      enable row level security;
alter table public.sessions            enable row level security;
alter table public.exercises           enable row level security;
alter table public.messages            enable row level security;
alter table public.exercise_solutions  enable row level security;
alter table public.attempts            enable row level security;
alter table public.mastery_checks      enable row level security;
alter table public.learning_evidence   enable row level security;
alter table public.safety_events       enable row level security;
alter table public.platform_settings   enable row level security;
alter table public.feature_switches    enable row level security;
alter table public.audit_log           enable row level security;
alter table public.model_calls         enable row level security;
alter table public.jobs                enable row level security;
alter table public.rate_limits         enable row level security;

-- ---------------------------------------------------------------------------
-- Helper: is the signed-in user a parent linked to this learner?
-- SECURITY DEFINER so policies can consult parent_links without recursion.
-- ---------------------------------------------------------------------------

create function public.is_linked_parent_of(target_learner uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.parent_links pl
    join public.accounts a on a.id = pl.parent_id and a.role = 'parent'
    where pl.parent_id = (select auth.uid()) and pl.learner_id = target_learner
  );
$$;

revoke execute on function public.is_linked_parent_of(uuid) from public, anon;
grant execute on function public.is_linked_parent_of(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- SELECT grants and policies (docs/03, "RLS select policies")
-- ---------------------------------------------------------------------------

grant select on public.accounts, public.learner_profiles, public.parent_links, public.consents,
  public.courses, public.course_uploads, public.sessions, public.messages,
  public.exercises, public.attempts, public.mastery_checks, public.learning_evidence
  to authenticated;

-- accounts: own row; a parent also sees linked learners.
create policy accounts_select on public.accounts for select to authenticated
  using (id = (select auth.uid()) or public.is_linked_parent_of(id));

create policy learner_profiles_select on public.learner_profiles for select to authenticated
  using (learner_id = (select auth.uid()) or public.is_linked_parent_of(learner_id));

create policy parent_links_select on public.parent_links for select to authenticated
  using (parent_id = (select auth.uid()) or learner_id = (select auth.uid()));

create policy consents_select on public.consents for select to authenticated
  using (learner_id = (select auth.uid()) or public.is_linked_parent_of(learner_id));

-- Course content and conversations: the learner only. Parents never see them.
create policy courses_select on public.courses for select to authenticated
  using (learner_id = (select auth.uid()));

create policy course_uploads_select on public.course_uploads for select to authenticated
  using (exists (select 1 from public.courses c where c.id = course_id and c.learner_id = (select auth.uid())));

create policy sessions_select on public.sessions for select to authenticated
  using (learner_id = (select auth.uid()));

create policy messages_select on public.messages for select to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and s.learner_id = (select auth.uid())));

-- Learning progress: the learner and linked parents.
create policy exercises_select on public.exercises for select to authenticated
  using (learner_id = (select auth.uid()) or public.is_linked_parent_of(learner_id));

create policy attempts_select on public.attempts for select to authenticated
  using (exists (
    select 1 from public.exercises e
    where e.id = exercise_id
      and (e.learner_id = (select auth.uid()) or public.is_linked_parent_of(e.learner_id))
  ));

create policy mastery_checks_select on public.mastery_checks for select to authenticated
  using (exists (
    select 1 from public.exercises e
    where e.id = exercise_id
      and (e.learner_id = (select auth.uid()) or public.is_linked_parent_of(e.learner_id))
  ));

create policy learning_evidence_select on public.learning_evidence for select to authenticated
  using (learner_id = (select auth.uid()) or public.is_linked_parent_of(learner_id));

-- No policies (and no grants) for: organizations, tester_invitations,
-- approved_testers, learner_logins, exercise_solutions, safety_events,
-- platform_settings, feature_switches, audit_log, model_calls, jobs,
-- rate_limits. Only server code with the service-role key reads them.

-- ---------------------------------------------------------------------------
-- Views without content. They run with the owner's rights, so each filters
-- on auth.uid() itself and exposes only the listed columns.
-- ---------------------------------------------------------------------------

-- A parent sees session times of linked learners, never modes, courses or messages.
create view public.parent_session_times with (security_barrier = true) as
  select s.learner_id, s.id as session_id, s.started_at, s.ended_at, s.active_seconds
  from public.sessions s
  where public.is_linked_parent_of(s.learner_id);

-- A learner sees the status of their own background jobs (no errors).
create view public.my_jobs with (security_barrier = true) as
  select j.id, j.kind, j.target_id, j.status, j.created_at, j.finished_at
  from public.jobs j
  where j.learner_id = (select auth.uid());

revoke all on public.parent_session_times, public.my_jobs from public, anon, authenticated;
grant select on public.parent_session_times, public.my_jobs to authenticated;
