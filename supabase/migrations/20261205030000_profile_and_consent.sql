-- Step 1.5: learner profile, parent permission and agreements (docs/02 step 1.5, docs/05).
-- Every write goes through these server-only functions (service role), each
-- with its own checks and an audit entry. The browser still writes nothing.

-- The adult's own AI-use rule from T3 ("you write it; AURÈLE will remind you of it").
alter table public.learner_profiles
  add column personal_ai_rule text check (personal_ai_rule is null or length(personal_ai_rule) between 1 and 200);

-- Version ids look like "agreement.teen.v0.1".
alter table public.consents
  add constraint consents_text_version_format check (text_version ~ '^[a-z_]+(\.[a-z_]+)*\.v[0-9]+\.[0-9]+$');

-- At most one active (not withdrawn) consent of each kind per learner.
create unique index consents_one_active_per_kind on public.consents (learner_id, kind) where withdrawn_at is null;

-- ---------------------------------------------------------------------------
-- Profile: an adult tester creates their own; a teen's profile was created by
-- the parent (birth date and country), and the teen completes the rest.
-- Birth date, audience and country are never changed here.
-- ---------------------------------------------------------------------------
create function public.save_learner_profile(
  p_learner_id uuid, p_birth_date date, p_country text,
  p_curriculum text, p_level text, p_subjects text[], p_language text
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_role text;
  v_profile public.learner_profiles%rowtype;
  v_audience text;
  v_subjects text[];
begin
  select role into v_role from public.accounts where id = p_learner_id;
  if v_role is distinct from 'learner' then
    raise exception 'not_a_learner' using errcode = 'P0001';
  end if;

  if length(trim(coalesce(p_curriculum, ''))) not between 1 and 80
     or length(trim(coalesce(p_level, ''))) not between 1 and 40 then
    raise exception 'invalid_profile' using errcode = 'P0001';
  end if;
  select coalesce(array_agg(distinct lower(trim(s))), '{}') into v_subjects
  from unnest(coalesce(p_subjects, '{}')) s where length(trim(s)) > 0;
  if cardinality(v_subjects) not between 1 and 10
     or exists (select 1 from unnest(v_subjects) s where length(s) > 40) then
    raise exception 'invalid_profile' using errcode = 'P0001';
  end if;

  select * into v_profile from public.learner_profiles where learner_id = p_learner_id for update;

  if not found then
    -- Only adults create their own profile (teens get theirs from the parent
    -- setup flow). Nothing is stored for anyone under 18.
    if p_birth_date is null or p_country is null then
      raise exception 'invalid_profile' using errcode = 'P0001';
    end if;
    v_audience := public.audience_for(p_birth_date, current_date);
    if v_audience is distinct from 'adult' then
      raise exception 'adult_only' using errcode = 'P0001';
    end if;
    insert into public.learner_profiles (learner_id, birth_date, audience, country, curriculum, level, subjects, language)
    values (p_learner_id, p_birth_date, 'adult', p_country, trim(p_curriculum), trim(p_level), v_subjects, p_language);
    insert into public.audit_log (actor_id, action, target, details)
    values (p_learner_id, 'learner_profile.created', 'account:' || p_learner_id, '{}');
    return;
  end if;

  if v_profile.status <> 'active' then
    raise exception 'not_active' using errcode = 'P0001';
  end if;
  update public.learner_profiles
  set curriculum = trim(p_curriculum), level = trim(p_level), subjects = v_subjects, language = p_language
  where learner_id = p_learner_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Parent permission (T4). Only a signed-in parent linked to the teen. Children
-- need verified parental consent (Milestone 2), so they are refused here.
-- ---------------------------------------------------------------------------
create function public.assert_linked_parent(p_parent_id uuid, p_learner_id uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_audience text;
  v_status text;
begin
  if not exists (select 1 from public.accounts where id = p_parent_id and role = 'parent')
     or not exists (select 1 from public.parent_links where parent_id = p_parent_id and learner_id = p_learner_id) then
    raise exception 'not_linked' using errcode = 'P0001';
  end if;
  select audience, status into v_audience, v_status from public.learner_profiles where learner_id = p_learner_id;
  if v_audience is null then
    raise exception 'not_linked' using errcode = 'P0001';
  end if;
  if v_status <> 'active' then
    raise exception 'not_active' using errcode = 'P0001';
  end if;
  return v_audience;
end;
$$;

create function public.record_parent_permission(p_parent_id uuid, p_learner_id uuid, p_version text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_audience text := public.assert_linked_parent(p_parent_id, p_learner_id);
  v_existing public.consents%rowtype;
  v_id uuid;
begin
  if v_audience = 'child_10_12' then
    raise exception 'vpc_required' using errcode = 'P0001';
  end if;
  if v_audience <> 'teen_13_17' then
    raise exception 'not_needed' using errcode = 'P0001';
  end if;

  select * into v_existing from public.consents
  where learner_id = p_learner_id and kind = 'parent_permission' and withdrawn_at is null
  for update;
  if found then
    if v_existing.text_version = p_version then
      return v_existing.id;               -- already given: a double tap records nothing new
    end if;
    -- A newer text replaces the older permission.
    update public.consents set withdrawn_at = now() where id = v_existing.id;
  end if;

  insert into public.consents (learner_id, given_by, kind, method, text_version)
  values (p_learner_id, p_parent_id, 'parent_permission', 'parent_account', p_version)
  returning id into v_id;
  insert into public.audit_log (actor_id, action, target, details)
  values (p_parent_id, 'consent.parent_permission.given', 'account:' || p_learner_id, jsonb_build_object('text_version', p_version));
  return v_id;
end;
$$;

create function public.withdraw_parent_permission(p_parent_id uuid, p_learner_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_count int;
begin
  -- A paused teen's permission can still be withdrawn, so only the link is checked.
  if not exists (select 1 from public.accounts where id = p_parent_id and role = 'parent')
     or not exists (select 1 from public.parent_links where parent_id = p_parent_id and learner_id = p_learner_id) then
    raise exception 'not_linked' using errcode = 'P0001';
  end if;
  update public.consents set withdrawn_at = now()
  where learner_id = p_learner_id and kind = 'parent_permission' and withdrawn_at is null;
  get diagnostics v_count = row_count;
  if v_count > 0 then
    insert into public.audit_log (actor_id, action, target, details)
    values (p_parent_id, 'consent.parent_permission.withdrawn', 'account:' || p_learner_id, '{}');
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The learner's own agreement: T3 for adults, T1 for teens (after the parent's
-- permission). Children are refused until verified parental consent exists.
-- ---------------------------------------------------------------------------
create function public.record_learner_agreement(
  p_learner_id uuid, p_kind text, p_version text, p_personal_rule text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_profile public.learner_profiles%rowtype;
  v_existing public.consents%rowtype;
  v_rule text := nullif(trim(coalesce(p_personal_rule, '')), '');
  v_id uuid;
begin
  if not exists (select 1 from public.accounts where id = p_learner_id and role = 'learner') then
    raise exception 'not_a_learner' using errcode = 'P0001';
  end if;
  select * into v_profile from public.learner_profiles where learner_id = p_learner_id for update;
  if not found then
    raise exception 'needs_profile' using errcode = 'P0001';
  end if;
  if v_profile.status <> 'active' then
    raise exception 'not_active' using errcode = 'P0001';
  end if;

  if v_profile.audience = 'child_10_12' then
    raise exception 'vpc_required' using errcode = 'P0001';
  elsif v_profile.audience = 'adult' and p_kind is distinct from 'adult_terms' then
    raise exception 'wrong_agreement' using errcode = 'P0001';
  elsif v_profile.audience = 'teen_13_17' then
    if p_kind is distinct from 'responsibility_agreement' then
      raise exception 'wrong_agreement' using errcode = 'P0001';
    end if;
    if v_rule is not null then
      raise exception 'wrong_agreement' using errcode = 'P0001';
    end if;
    if not exists (
      select 1 from public.consents c
      join public.parent_links l on l.parent_id = c.given_by and l.learner_id = c.learner_id
      where c.learner_id = p_learner_id and c.kind = 'parent_permission' and c.withdrawn_at is null
    ) then
      raise exception 'needs_parent_permission' using errcode = 'P0001';
    end if;
  end if;

  if v_rule is not null and length(v_rule) > 200 then
    raise exception 'invalid_rule' using errcode = 'P0001';
  end if;

  select * into v_existing from public.consents
  where learner_id = p_learner_id and kind = p_kind and withdrawn_at is null
  for update;
  if found and v_existing.text_version = p_version then
    v_id := v_existing.id;                -- already agreed: nothing new is recorded
  else
    if found then
      update public.consents set withdrawn_at = now() where id = v_existing.id;
    end if;
    insert into public.consents (learner_id, given_by, kind, method, text_version)
    values (p_learner_id, p_learner_id, p_kind, 'in_app', p_version)
    returning id into v_id;
    insert into public.audit_log (actor_id, action, target, details)
    values (p_learner_id, 'consent.' || p_kind || '.given', 'account:' || p_learner_id, jsonb_build_object('text_version', p_version));
  end if;

  if v_profile.audience = 'adult' then
    update public.learner_profiles set personal_ai_rule = v_rule where learner_id = p_learner_id;
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Execute rights: service role only.
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.save_learner_profile(uuid, date, text, text, text, text[], text)',
    'public.assert_linked_parent(uuid, uuid)',
    'public.record_parent_permission(uuid, uuid, text)',
    'public.withdraw_parent_permission(uuid, uuid)',
    'public.record_learner_agreement(uuid, text, text, text)'
  ] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
