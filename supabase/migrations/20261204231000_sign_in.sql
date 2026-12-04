-- Step 1.4: sign-in for testers, parents and teens (docs/05 "Sign-in").
-- Every function here is server-only (service role) and writes its audit entry
-- in the same transaction.

-- ---------------------------------------------------------------------------
-- Invited testers can be adult learners or parents (parents are adults too).
-- ---------------------------------------------------------------------------
alter table public.tester_invitations
  add column role text not null default 'learner' check (role in ('learner','parent'));

drop function public.create_tester_invitation(uuid, text, text, timestamptz);

create function public.create_tester_invitation(
  p_admin_id uuid, p_email text, p_token_hash text, p_expires_at timestamptz, p_role text default 'learner'
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_email text := lower(trim(p_email));
begin
  if not exists (select 1 from public.accounts where id = p_admin_id and role = 'platform_admin') then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  if p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid_token_hash' using errcode = 'P0001';
  end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;
  if p_role not in ('learner','parent') then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;

  insert into public.tester_invitations (email, token_hash, invited_by, expires_at, role)
  values (v_email, p_token_hash, p_admin_id, p_expires_at, p_role)
  returning id into v_id;

  insert into public.audit_log (actor_id, action, target, details)
  values (p_admin_id, 'tester_invitation.created', 'tester_invitation:' || v_id,
          jsonb_build_object('expires_at', p_expires_at, 'role', p_role));
  return v_id;
end;
$$;

create or replace function public.accept_tester_invitation(
  p_token_hash text, p_user_id uuid, p_display_name text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.tester_invitations%rowtype;
  v_user_email text;
  v_name text := trim(p_display_name);
begin
  select * into v_inv from public.tester_invitations where token_hash = p_token_hash for update;
  if not found or v_inv.used_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  select lower(email) into v_user_email from auth.users where id = p_user_id;
  if v_user_email is null or v_user_email <> lower(v_inv.email) then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'invalid_display_name' using errcode = 'P0001';
  end if;

  insert into public.accounts (id, role, display_name, login_kind, is_synthetic)
  values (p_user_id, v_inv.role, v_name, 'email', false);
  insert into public.approved_testers (account_id, approved_by) values (p_user_id, v_inv.invited_by);
  update public.tester_invitations set used_by = p_user_id, used_at = now() where id = v_inv.id;
  insert into public.audit_log (actor_id, action, target, details)
  values (p_user_id, 'tester_invitation.accepted', 'tester_invitation:' || v_inv.id, jsonb_build_object('role', v_inv.role));
end;
$$;

-- ---------------------------------------------------------------------------
-- Audience from birth date (docs/05 "Age and audiences"). Same rule as
-- src/lib/auth/age.ts. Returns null under 10 (rejected).
-- ---------------------------------------------------------------------------
create function public.audience_for(p_birth_date date, p_today date default current_date)
returns text
language sql stable set search_path = ''
as $$
  select case
    when p_birth_date is null or p_birth_date > p_today then null
    when extract(year from age(p_today, p_birth_date)) < 10 then null
    when extract(year from age(p_today, p_birth_date)) < 13 then 'child_10_12'
    when extract(year from age(p_today, p_birth_date)) < 18 then 'teen_13_17'
    else 'adult'
  end
$$;

-- ---------------------------------------------------------------------------
-- Teen invitations sent by a parent ("own email" option). Server-only.
-- ---------------------------------------------------------------------------
create table public.learner_invitations (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid not null references public.accounts(id) on delete cascade,
  email text not null,
  display_name text not null check (length(display_name) between 1 and 80),
  birth_date date not null,
  country text not null check (country ~ '^[A-Z]{2}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  used_by uuid references public.accounts(id) on delete set null,
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check (used_by is null or used_at is not null)
);
create index on public.learner_invitations (parent_id);
alter table public.learner_invitations enable row level security;
revoke all on public.learner_invitations from anon, authenticated;

-- Shared checks for a parent adding a learner.
create function public.assert_parent_can_add_learner(p_parent_id uuid, p_birth_date date) returns text
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_audience text := public.audience_for(p_birth_date);
begin
  if not exists (select 1 from public.accounts where id = p_parent_id and role = 'parent') then
    raise exception 'not_parent' using errcode = 'P0001';
  end if;
  -- Children (10–12) stay locked until verified parental consent exists (Milestone 2);
  -- adults sign up for themselves.
  if v_audience is distinct from 'teen_13_17' then
    raise exception 'audience_not_allowed' using errcode = 'P0001';
  end if;
  return v_audience;
end;
$$;

-- "Parent-managed username" option: the server has already created the auth
-- user with an internal address; this records everything else atomically.
create function public.create_parent_managed_learner(
  p_parent_id uuid, p_user_id uuid, p_username text, p_display_name text, p_birth_date date, p_country text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_audience text := public.assert_parent_can_add_learner(p_parent_id, p_birth_date);
begin
  insert into public.accounts (id, role, display_name, login_kind, is_synthetic)
  values (p_user_id, 'learner', trim(p_display_name), 'parent_managed', false);
  insert into public.learner_profiles (learner_id, birth_date, audience, country, language)
  values (p_user_id, p_birth_date, v_audience, p_country, 'en');
  insert into public.learner_logins (learner_id, username_normalized, auth_user_id, managed_by_parent)
  values (p_user_id, p_username, p_user_id, p_parent_id);
  insert into public.parent_links (parent_id, learner_id) values (p_parent_id, p_user_id);
  insert into public.audit_log (actor_id, action, target, details)
  values (p_parent_id, 'learner.created_by_parent', 'account:' || p_user_id, jsonb_build_object('login_kind', 'parent_managed'));
end;
$$;

create function public.create_learner_invitation(
  p_parent_id uuid, p_email text, p_display_name text, p_birth_date date, p_country text,
  p_token_hash text, p_expires_at timestamptz
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_email text := lower(trim(p_email));
begin
  perform public.assert_parent_can_add_learner(p_parent_id, p_birth_date);
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  if p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid_expiry' using errcode = 'P0001';
  end if;
  insert into public.learner_invitations (parent_id, email, display_name, birth_date, country, token_hash, expires_at)
  values (p_parent_id, v_email, trim(p_display_name), p_birth_date, p_country, p_token_hash, p_expires_at)
  returning id into v_id;
  insert into public.audit_log (actor_id, action, target, details)
  values (p_parent_id, 'learner_invitation.created', 'learner_invitation:' || v_id, '{}');
  return v_id;
end;
$$;

-- The link to the parent is created only when the teen accepts (docs/05).
create function public.accept_learner_invitation(p_token_hash text, p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_inv public.learner_invitations%rowtype;
  v_user_email text;
  v_audience text;
begin
  select * into v_inv from public.learner_invitations where token_hash = p_token_hash for update;
  if not found or v_inv.used_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  select lower(email) into v_user_email from auth.users where id = p_user_id;
  if v_user_email is null or v_user_email <> v_inv.email then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  v_audience := public.assert_parent_can_add_learner(v_inv.parent_id, v_inv.birth_date);

  insert into public.accounts (id, role, display_name, login_kind, is_synthetic)
  values (p_user_id, 'learner', v_inv.display_name, 'email', false);
  insert into public.learner_profiles (learner_id, birth_date, audience, country, language)
  values (p_user_id, v_inv.birth_date, v_audience, v_inv.country, 'en');
  insert into public.parent_links (parent_id, learner_id) values (v_inv.parent_id, p_user_id);
  update public.learner_invitations set used_by = p_user_id, used_at = now() where id = v_inv.id;
  insert into public.audit_log (actor_id, action, target, details)
  values (p_user_id, 'learner_invitation.accepted', 'learner_invitation:' || v_inv.id, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Parent-only password reset for parent-managed logins.
-- ---------------------------------------------------------------------------
-- Returns the auth user id only if this parent manages this learner's login
-- and is linked to them. Raises otherwise.
create function public.parent_managed_login_for(p_parent_id uuid, p_learner_id uuid) returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_auth uuid;
begin
  select ll.auth_user_id into v_auth
  from public.learner_logins ll
  join public.accounts p on p.id = ll.managed_by_parent and p.role = 'parent'
  join public.parent_links pl on pl.parent_id = ll.managed_by_parent and pl.learner_id = ll.learner_id
  where ll.learner_id = p_learner_id and ll.managed_by_parent = p_parent_id;
  if v_auth is null then
    raise exception 'not_allowed' using errcode = 'P0001';
  end if;
  return v_auth;
end;
$$;

create function public.record_parent_password_reset(p_parent_id uuid, p_learner_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform public.parent_managed_login_for(p_parent_id, p_learner_id);
  update public.learner_logins set password_reset_at = now() where learner_id = p_learner_id;
  insert into public.audit_log (actor_id, action, target, details)
  values (p_parent_id, 'learner.password_reset_by_parent', 'account:' || p_learner_id, '{}');
end;
$$;

-- ---------------------------------------------------------------------------
-- Rate limits (fixed window). Keys are hashes, never raw usernames or IPs.
-- ---------------------------------------------------------------------------
create function public.rate_limit_blocked(p_keys text[], p_max int, p_window interval) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.rate_limits
    where key = any(p_keys) and window_start > now() - p_window and count >= p_max
  )
$$;

create function public.rate_limit_fail(p_keys text[], p_window interval) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  k text;
begin
  foreach k in array p_keys loop
    insert into public.rate_limits as r (key, window_start, count) values (k, now(), 1)
    on conflict (key) do update set
      count = case when r.window_start <= now() - p_window then 1 else r.count + 1 end,
      window_start = case when r.window_start <= now() - p_window then now() else r.window_start end;
  end loop;
end;
$$;

create function public.rate_limit_clear(p_keys text[]) returns void
language sql security definer set search_path = ''
as $$
  delete from public.rate_limits where key = any(p_keys)
$$;

-- ---------------------------------------------------------------------------
-- Execute rights: service role only.
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_tester_invitation(uuid, text, text, timestamptz, text)',
    'public.accept_tester_invitation(text, uuid, text)',
    'public.audience_for(date, date)',
    'public.assert_parent_can_add_learner(uuid, date)',
    'public.create_parent_managed_learner(uuid, uuid, text, text, date, text)',
    'public.create_learner_invitation(uuid, text, text, date, text, text, timestamptz)',
    'public.accept_learner_invitation(text, uuid)',
    'public.parent_managed_login_for(uuid, uuid)',
    'public.record_parent_password_reset(uuid, uuid)',
    'public.rate_limit_blocked(text[], int, interval)',
    'public.rate_limit_fail(text[], interval)',
    'public.rate_limit_clear(text[])'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
