-- SYNTHETIC TEST DATA: local and test databases only.
--
-- Loaded by `supabase db reset` and `supabase start`, never by
-- `supabase db push`, so it never reaches production. Every account is
-- is_synthetic = true and uses a reserved .invalid address. No real person's
-- information, and never a real child's or teen's (CLAUDE.md rule 13).
-- Password for every synthetic account: synthetic-only-password

do $$
declare
  pw text := extensions.crypt('synthetic-only-password', extensions.gen_salt('bf'));
  u record;
begin
  for u in
    select * from (values
      ('5e000000-0000-4000-8000-000000000001'::uuid, 'admin@synthetic.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000002'::uuid, 'adult.tester@synthetic.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000003'::uuid, 'parent@synthetic.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000004'::uuid, '5e000000-0000-4000-8000-000000000004@learners.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000005'::uuid, 'child@synthetic.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000006'::uuid, 'not.a.tester@synthetic.aurele.invalid'),
      ('5e000000-0000-4000-8000-000000000007'::uuid, 'other.parent@synthetic.aurele.invalid')
    ) as t(id, email)
  loop
    insert into auth.users (
      id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
      u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.email, pw, now(),
      '{"provider":"email","providers":["email"]}', '{}', now(), now(),
      '', '', '', ''
    );
    insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), u.id, u.id::text, 'email',
      jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true), now(), now(), now());
  end loop;
end $$;

insert into public.accounts (id, role, display_name, login_kind, is_synthetic) values
  ('5e000000-0000-4000-8000-000000000001', 'platform_admin', 'Synthetic Admin',        'email',          true),
  ('5e000000-0000-4000-8000-000000000002', 'learner',        'Synthetic Adult Tester', 'email',          true),
  ('5e000000-0000-4000-8000-000000000003', 'parent',         'Synthetic Parent',       'email',          true),
  ('5e000000-0000-4000-8000-000000000004', 'learner',        'Synthetic Teen',         'parent_managed', true),
  ('5e000000-0000-4000-8000-000000000005', 'learner',        'Synthetic Child',        'email',          true),
  ('5e000000-0000-4000-8000-000000000006', 'learner',        'Synthetic Non-Tester',   'email',          true),
  ('5e000000-0000-4000-8000-000000000007', 'parent',         'Synthetic Other Parent', 'email',          true);

insert into public.approved_testers (account_id, approved_by) values
  ('5e000000-0000-4000-8000-000000000001', '5e000000-0000-4000-8000-000000000001'),
  ('5e000000-0000-4000-8000-000000000002', '5e000000-0000-4000-8000-000000000001'),
  -- Parents are adults, so they can be invited testers. Minors never are.
  ('5e000000-0000-4000-8000-000000000003', '5e000000-0000-4000-8000-000000000001'),
  ('5e000000-0000-4000-8000-000000000007', '5e000000-0000-4000-8000-000000000001');

insert into public.learner_profiles (learner_id, birth_date, audience, country, curriculum, level, subjects, language) values
  ('5e000000-0000-4000-8000-000000000002', (current_date - interval '30 years')::date, 'adult',       'US', 'US college', 'college',  '{math}', 'en'),
  ('5e000000-0000-4000-8000-000000000004', (current_date - interval '15 years')::date, 'teen_13_17',  'US', 'US high school', 'grade 10', '{math}', 'en'),
  ('5e000000-0000-4000-8000-000000000005', (current_date - interval '11 years')::date, 'child_10_12', 'US', 'US middle school', 'grade 6', '{math}', 'en'),
  ('5e000000-0000-4000-8000-000000000006', (current_date - interval '25 years')::date, 'adult',       'US', null, null, '{}', 'en');

insert into public.parent_links (parent_id, learner_id) values
  ('5e000000-0000-4000-8000-000000000003', '5e000000-0000-4000-8000-000000000004'),
  ('5e000000-0000-4000-8000-000000000003', '5e000000-0000-4000-8000-000000000005');

insert into public.learner_logins (learner_id, username_normalized, auth_user_id, managed_by_parent) values
  ('5e000000-0000-4000-8000-000000000004', 'synth_teen', '5e000000-0000-4000-8000-000000000004', '5e000000-0000-4000-8000-000000000003');
