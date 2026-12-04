-- Step 1.3: private testing (docs/05). Server-only functions that change
-- tester access in one transaction together with their audit entry.
-- Only the service role (server code) may execute them.

-- Create an invitation. Only the token's SHA-256 hash is stored.
create function public.create_tester_invitation(
  p_admin_id uuid, p_email text, p_token_hash text, p_expires_at timestamptz
) returns uuid
language plpgsql
security definer
set search_path = ''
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

  insert into public.tester_invitations (email, token_hash, invited_by, expires_at)
  values (v_email, p_token_hash, p_admin_id, p_expires_at)
  returning id into v_id;

  insert into public.audit_log (actor_id, action, target, details)
  values (p_admin_id, 'tester_invitation.created', 'tester_invitation:' || v_id,
          jsonb_build_object('expires_at', p_expires_at));
  return v_id;
end;
$$;

-- Accept an invitation for an auth user the server has just created with the
-- invitation's email address. Single use, unexpired, email must match.
create function public.accept_tester_invitation(
  p_token_hash text, p_user_id uuid, p_display_name text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.tester_invitations%rowtype;
  v_user_email text;
  v_name text := trim(p_display_name);
begin
  select * into v_inv from public.tester_invitations
  where token_hash = p_token_hash
  for update;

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
  values (p_user_id, 'learner', v_name, 'email', false);

  insert into public.approved_testers (account_id, approved_by)
  values (p_user_id, v_inv.invited_by);

  update public.tester_invitations
  set used_by = p_user_id, used_at = now()
  where id = v_inv.id;

  insert into public.audit_log (actor_id, action, target, details)
  values (p_user_id, 'tester_invitation.accepted', 'tester_invitation:' || v_inv.id, '{}');
end;
$$;

-- Revoke a tester. The admin account itself cannot be revoked here.
create function public.revoke_tester(
  p_admin_id uuid, p_account_id uuid, p_reason text
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.accounts where id = p_admin_id and role = 'platform_admin') then
    raise exception 'not_admin' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.accounts where id = p_account_id and role = 'platform_admin') then
    raise exception 'cannot_revoke_admin' using errcode = 'P0001';
  end if;
  if coalesce(length(trim(p_reason)), 0) = 0 then
    raise exception 'reason_required' using errcode = 'P0001';
  end if;

  update public.approved_testers set revoked_at = now()
  where account_id = p_account_id and revoked_at is null;
  if not found then
    raise exception 'not_an_active_tester' using errcode = 'P0001';
  end if;

  insert into public.audit_log (actor_id, action, target, details, reason)
  values (p_admin_id, 'tester.revoked', 'account:' || p_account_id, '{}', trim(p_reason));
end;
$$;

revoke execute on function public.create_tester_invitation(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.accept_tester_invitation(text, uuid, text) from public, anon, authenticated;
revoke execute on function public.revoke_tester(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.create_tester_invitation(uuid, text, text, timestamptz) to service_role;
grant execute on function public.accept_tester_invitation(text, uuid, text) to service_role;
grant execute on function public.revoke_tester(uuid, uuid, text) to service_role;
