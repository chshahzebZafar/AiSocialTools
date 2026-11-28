-- Refuse agent mailboxes at sign-up, in Postgres.
--
-- The check in AuthProvider.tsx runs in the browser, and the browser registers
-- against Supabase directly, so anything calling the Auth API skips it. That is
-- how dvcv42z1@mail.grokbot.com got an account the day after the block shipped.
-- This one runs inside Supabase's own sign-up path, so there is nothing to skip.
--
-- Two deliberate choices, both about what happens when this goes wrong:
--
--   Fail open. Every statement below is wrapped so that any unexpected error
--   returns "allow". A Postgres error inside this hook fails the sign-up it is
--   running for, and a bug here would lock every real person out of the site
--   while the only thing it was meant to stop is an agent that still cannot
--   submit anything - the submit routes refuse those server-side regardless.
--   Letting a bad signup through is recoverable; locking out every customer is
--   not.
--
--   The list lives in a table, not in the function. Adding a domain is then an
--   insert rather than a migration and a deploy, which matters because these
--   services appear faster than release cycles: AgentMail provisions inboxes by
--   API call with no DNS setup, so a new domain costs its users nothing.
--
-- NOTE lib/blocked-domains.ts carries the same list for the browser and the API
-- routes. This table is the authoritative one. When you add a domain here, add
-- it there too, or the browser will let someone fill in a form before Supabase
-- turns them away.
--
-- Idempotent. Run after 0010. Enabling it is a separate manual step - see the
-- bottom of this file.

create table if not exists public.blocked_email_domains (
  domain     text primary key,
  reason     text,
  added_at   timestamptz not null default now()
);

insert into public.blocked_email_domains (domain, reason) values
  ('mail.grokbot.com',  'Grok Bot agent mailboxes'),
  ('agentmail.to',      'AgentMail - inboxes provisioned by API for AI agents'),
  ('mailcat.ai',        'agent mailbox service'),
  ('in.distriova.com',  'agent mailbox service'),
  ('thereisnomoat.fyi', 'agent mailbox service')
on conflict (domain) do nothing;

-- Only the auth admin reads this, and only through the hook.
alter table public.blocked_email_domains enable row level security;
revoke all on public.blocked_email_domains from anon, authenticated;
grant select on public.blocked_email_domains to supabase_auth_admin;

/**
 * Supabase calls this before it writes a new user row.
 *
 * Returns '{}' to allow, or an error object to refuse. Deliberately not
 * `security definer`: the documented security model is explicit grants to
 * supabase_auth_admin instead, so the function runs as the caller and cannot be
 * used as a privilege ladder from anywhere else.
 */
create or replace function public.before_user_created_hook(event jsonb)
returns jsonb
language plpgsql
as $$
declare
  -- v_ prefixes are not decoration. The first version of this named a variable
  -- "domain", which is also the column name in blocked_email_domains, so the
  -- WHERE clause was ambiguous and raised at runtime. The exception handler
  -- below caught it and returned "allow", which meant the hook installed
  -- cleanly, looked right, and let every agent through. A test caught it; the
  -- fail-open path is why it was silent.
  v_addr    text;
  v_domain  text;
  v_hit     text;
begin
  v_addr := lower(coalesce(event->'user'->>'email', ''));

  -- No address to judge: not this hook's business.
  if v_addr = '' or position('@' in v_addr) = 0 then
    return '{}'::jsonb;
  end if;

  v_domain := split_part(v_addr, '@', 2);
  if v_domain = '' then
    return '{}'::jsonb;
  end if;

  -- Exact match, or any subdomain of a listed one, so a provider moving to
  -- inbox@x.agentmail.to does not walk straight through.
  select b.domain into v_hit
    from public.blocked_email_domains b
   where v_domain = b.domain
      or v_domain like '%.' || b.domain
   limit 1;

  if v_hit is not null then
    return jsonb_build_object(
      'error', jsonb_build_object(
        'http_code', 400,
        -- Reaches the person signing up, so it says what to do next rather
        -- than accusing them of being a bot. Somebody using one of these
        -- services for their own privacy gets this message too.
        'message',
          'We cannot accept sign-ups from automated agent mailboxes. ' ||
          'Please use an address at your own domain, or contact us and we will take it from there.'
      )
    );
  end if;

  return '{}'::jsonb;

exception
  when others then
    -- Fail open, loudly. A broken check must never become a closed front door.
    raise warning 'before_user_created_hook failed open: %', sqlerrm;
    return '{}'::jsonb;
end;
$$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.before_user_created_hook(jsonb) from anon, authenticated, public;


-- ---------------------------------------------------------------------------
-- Self-test. This aborts the migration if the function does not actually work.
--
-- It exists because the first version of this file installed cleanly, reported
-- success, and blocked nothing: a variable named the same as a column made the
-- lookup ambiguous, the exception handler caught the error and returned
-- "allow", and the only visible symptom was agents continuing to sign up. A
-- hook that fails open is the right design and a hook that fails open silently
-- is a trap, so the trap is sprung here instead of in production.
-- ---------------------------------------------------------------------------
do $$
declare
  v_allow  jsonb;
  v_block  jsonb;
  v_sub    jsonb;
  v_upper  jsonb;
  v_empty  jsonb;
begin
  v_allow := public.before_user_created_hook('{"user":{"email":"a-real-person@example.com"}}'::jsonb);
  v_block := public.before_user_created_hook('{"user":{"email":"bot@agentmail.to"}}'::jsonb);
  v_sub   := public.before_user_created_hook('{"user":{"email":"bot@x.agentmail.to"}}'::jsonb);
  v_upper := public.before_user_created_hook('{"user":{"email":"bot@MAIL.GROKBOT.COM"}}'::jsonb);
  v_empty := public.before_user_created_hook('{}'::jsonb);

  -- The one that must never break: an ordinary address signs up.
  if v_allow <> '{}'::jsonb then
    raise exception 'HOOK WOULD LOCK OUT REAL USERS: a normal address was refused (%). Do not enable the hook.', v_allow;
  end if;

  -- A malformed payload must fall through to allow, not to an error.
  if v_empty <> '{}'::jsonb then
    raise exception 'HOOK FAILS CLOSED on a malformed payload (%). Do not enable the hook.', v_empty;
  end if;

  -- And the three it is actually for.
  if v_block->'error' is null then
    raise exception 'HOOK DOES NOTHING: agentmail.to was allowed. Check for a variable/column name clash.';
  end if;
  if v_sub->'error' is null then
    raise exception 'HOOK MISSES SUBDOMAINS: x.agentmail.to was allowed.';
  end if;
  if v_upper->'error' is null then
    raise exception 'HOOK IS CASE-SENSITIVE: MAIL.GROKBOT.COM was allowed.';
  end if;

  raise notice 'before_user_created_hook: all checks passed. Safe to enable in Authentication > Hooks.';
end;
$$;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- The hook does nothing until it is switched on, which is a dashboard step:
--
--   Authentication > Hooks > Before User Created
--     - type:     Postgres
--     - schema:   public
--     - function: before_user_created_hook
--     - enable it
--
-- Check it immediately afterwards, in this order:
--   1. Sign up with a real address you control  -> must succeed.
--   2. Sign up with anything @agentmail.to      -> must be refused.
-- If step 1 fails, turn the hook off on that same screen; sign-ups work again
-- straight away. Available on the Free plan.
-- ---------------------------------------------------------------------------
