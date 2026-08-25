-- CHANNEL WARS PRELAUNCH RESET
-- DESTRUCTIVE
-- USE ONLY BEFORE PUBLIC LAUNCH
-- DO NOT RUN AFTER REAL CUSTOMERS EXIST
--
-- Manual, one-time SQL for the production Supabase project.
-- Review this file, then run it in the SQL editor as a privileged role.
-- Do not apply this as a migration. Do not run it from application code.
--
-- This script:
--   RESETS  all 69 channel rows in place (ids and identities kept)
--   DELETES all channel_occupancy_stats rows (004 occupancy history)
--   RESETS  all channel_stats counters to 0 (one row per channel kept)
--   DELETES all channel_events, payment_attempts, processed_stripe_events
--   DELETES all broadcasters (CoachFrame, SparrowLaunch, QA brands, all others)
--   RESETS  app_settings.network_leader to {"broadcaster_id": null}
--
-- This script does NOT:
--   drop tables, views, functions, triggers, RLS, or grants
--   delete app_settings keys other than rewriting network_leader
--   delete blocked_domains, admin_audit, or storage.buckets
--   delete objects from the logos bucket (see scripts/cleanup-prelaunch-logos.mjs)
--   touch Stripe's sandbox or live Dashboard
--   reseed channel ids if count(*) <> 69 — it aborts instead
--
-- Foreign-key order:
--   occupancy + events + payment_attempts  →  channel reset  →  broadcasters
--
-- After this SQL: run supabase/verify_prelaunch_reset.sql, then the logo
-- cleanup utility, then cache refresh (documented at the bottom).

begin;

do $$
declare
  n int;
begin
  select count(*) into n from channels;
  if n <> 69 then
    raise exception
      'PRELAUNCH RESET ABORTED: channels has % rows, expected 69. Do not delete or reseed channel ids.',
      n;
  end if;
end $$;

-- Occupancy visit history from 004_occupancy_visits.sql.
-- Table: channel_occupancy_stats (FK to channels and broadcasters).
-- Trigger channels_rotate_occupancy is left in place; deleting first avoids
-- leftover closed rows when owners are nulled below.
delete from channel_occupancy_stats;

-- Ledger / checkout sandbox rows. Must go before broadcasters.
delete from channel_events;
delete from payment_attempts;
delete from processed_stripe_events;

-- Reset every channel in place. Trigger may close occupancy (none remain).
update channels
set
  owner_broadcaster_id = null,
  original_broadcaster_id = null,
  current_value_cents = 0,
  next_capture_price_cents = 500,
  capture_count = 0,
  version = 0,
  first_claimed_at = null,
        last_captured_at = null,
  frozen = false,
  updated_at = now();

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'channels'
      and column_name = 'held_since'
  ) then
    update channels set held_since = null;
  end if;
end $$;

-- Sweep occupancy again in case the owner-null trigger wrote a row.
delete from channel_occupancy_stats;

update channel_stats
set
  impressions = 0,
  outbound_clicks = 0,
  x_clicks = 0,
  page_views = 0,
  updated_at = now();

insert into channel_stats (
  channel_id, impressions, outbound_clicks, x_clicks, page_views, updated_at
)
select c.id, 0, 0, 0, 0, now()
from channels c
where not exists (
  select 1 from channel_stats s where s.channel_id = c.id
);

update app_settings
set
  value = '{"broadcaster_id": null}'::jsonb,
  updated_at = now()
where key = 'network_leader';

insert into app_settings (key, value, updated_at)
values ('network_leader', '{"broadcaster_id": null}'::jsonb, now())
on conflict (key) do nothing;

delete from broadcasters;

do $$
declare
  n_channels int;
  n_owned int;
  n_originals int;
  n_broadcasters int;
  n_occupancy int;
  n_events int;
  n_payments int;
  n_stripe int;
  n_stats int;
  n_nonzero_stats int;
begin
  select count(*) into n_channels from channels;
  select count(*) into n_owned from channels where owner_broadcaster_id is not null;
  select count(*) into n_originals from channels where original_broadcaster_id is not null;
  select count(*) into n_broadcasters from broadcasters;
  select count(*) into n_occupancy from channel_occupancy_stats;
  select count(*) into n_events from channel_events;
  select count(*) into n_payments from payment_attempts;
  select count(*) into n_stripe from processed_stripe_events;
  select count(*) into n_stats from channel_stats;
  select count(*) into n_nonzero_stats
    from channel_stats
    where impressions <> 0 or outbound_clicks <> 0 or x_clicks <> 0 or page_views <> 0;

  if n_channels <> 69 then
    raise exception 'PRELAUNCH RESET ABORTED after writes: channels has % rows, expected 69.', n_channels;
  end if;
  if n_owned <> 0 or n_originals <> 0 then
    raise exception 'PRELAUNCH RESET ABORTED: channels still have owners or originals.';
  end if;
  if n_broadcasters <> 0 then
    raise exception 'PRELAUNCH RESET ABORTED: broadcasters still has % rows.', n_broadcasters;
  end if;
  if n_occupancy <> 0 then
    raise exception 'PRELAUNCH RESET ABORTED: channel_occupancy_stats still has % rows.', n_occupancy;
  end if;
  if n_events <> 0 or n_payments <> 0 or n_stripe <> 0 then
    raise exception 'PRELAUNCH RESET ABORTED: ledger/payment/stripe event rows remain.';
  end if;
  if n_stats <> 69 or n_nonzero_stats <> 0 then
    raise exception 'PRELAUNCH RESET ABORTED: channel_stats not 69 zeroed rows (stats=%, nonzero=%).', n_stats, n_nonzero_stats;
  end if;
end $$;

commit;

-- ---------------------------------------------------------------------------
-- Not in the transaction (Storage is not Postgres table data we should DELETE)
--
-- Report remaining logos bucket objects. Expected after the Storage API
-- cleanup: 0 rows. SQL DELETE FROM storage.objects is not used here.
--
--   select name, created_at, metadata->>'mimetype' as mime
--   from storage.objects
--   where bucket_id = 'logos'
--   order by name;
--
-- Then run (manual, requires --confirm):
--   node scripts/cleanup-prelaunch-logos.mjs --confirm
--
-- Cache refresh after SQL + logos:
--   1. Vercel Production Redeploy of channel-wars (drops ISR + serverless memory)
--   2. Optional: signed-in POST /api/admin/revalidate
--   3. If Cloudflare sits in front, purge cache for / and /channel/*
--   Public pages use revalidate = 10 and PUBLIC_CACHE_SECONDS (default 10).
--   Do not wait for a long CDN TTL if you can redeploy/purge.
--
-- Stripe: local processed_stripe_events and payment_attempts are gone.
-- Sandbox Checkout sessions remain in the Stripe test Dashboard. Leave them.
--
-- admin_audit and blocked_domains are intentionally untouched.
-- ---------------------------------------------------------------------------
