-- Let the sign-up hook actually read its own blocklist.
--
-- 0011 enabled RLS on blocked_email_domains and granted SELECT to
-- supabase_auth_admin, but granted no policy. With RLS on and no policy that
-- role reads zero rows, so the hook looked up every address against an empty
-- table, found no match, and allowed everything. It was enabled, correctly
-- configured, and inert.
--
-- There is no self-test in this file, and that is deliberate. The first attempt
-- tried `set local role supabase_auth_admin` so it could test under the hook's
-- real conditions; the SQL editor's role is not permitted to assume that role,
-- the DO block raised, and because the editor runs the batch in a transaction
-- the policy was rolled back along with it - a test that prevented the fix it
-- was testing.
--
-- The honest check for this is a sign-up against the live Auth API, which is
-- the only one of four attempts that has reported the truth so far. It is at
-- the bottom of this file. Run it after applying this.
--
-- Idempotent. Run after 0011.

-- A configuration list - five domain names, no user data - so the policy is
-- simply "the auth admin may read it". anon and authenticated stay revoked
-- from 0011.
drop policy if exists blocked_email_domains_auth_admin_read on public.blocked_email_domains;
create policy blocked_email_domains_auth_admin_read
  on public.blocked_email_domains
  for select
  to supabase_auth_admin
  using (true);

notify pgrst, 'reload schema';

-- Confirms the policy exists and is pointed at the right role. This says
-- nothing about whether the hook works - only the live test below does that.
select
  policyname,
  roles::text as granted_to,
  cmd
from pg_policies
where schemaname = 'public'
  and tablename  = 'blocked_email_domains';

-- ---------------------------------------------------------------------------
-- THE REAL TEST - run this in a terminal, not here. It calls the Auth API the
-- way an agent does, skipping the browser check entirely.
--
--   curl -i -X POST "https://<project>.supabase.co/auth/v1/signup" \
--     -H "apikey: <anon key>" -H "Content-Type: application/json" \
--     -d '{"email":"hooktest@agentmail.to","password":"Tst-p4ssw0rd-Xq92"}'
--
-- PASS: HTTP 400, body contains "We cannot accept sign-ups".
-- FAIL: HTTP 200 and a user object - the hook is still inert, and that user
--       now exists. Remove it with:
--         delete from auth.users where email = 'hooktest@agentmail.to';
-- ---------------------------------------------------------------------------
