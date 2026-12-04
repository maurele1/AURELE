-- Deleting a tester's account must not be blocked by the invitation they used.
-- The invitation keeps used_at (it stays spent) and loses the link to the account.
alter table public.tester_invitations drop constraint tester_invitations_used_by_fkey;
alter table public.tester_invitations
  add constraint tester_invitations_used_by_fkey foreign key (used_by) references public.accounts(id) on delete set null;
alter table public.tester_invitations drop constraint tester_invitations_check;
alter table public.tester_invitations add constraint tester_invitations_used_check check (used_by is null or used_at is not null);
