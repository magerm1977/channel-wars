-- Convert public views to security_invoker so they run as the caller.
-- Callers get column-level SELECT only on sanitized fields; RLS still blocks writes.
-- Do not GRANT table-wide SELECT. Sensitive columns stay ungranted.

create or replace view public_broadcasters
with (security_invoker = true) as
  select
    id,
    slug,
    name,
    tagline,
    website_url,
    website_url is not null as has_website,
    x_handle,
    logo_url,
    created_at
  from broadcasters
  where status = 'active';

create or replace view public_channels
with (security_invoker = true) as
  select
    number,
    identity,
    owner_broadcaster_id,
    original_broadcaster_id,
    current_value_cents,
    next_capture_price_cents,
    capture_count,
    first_claimed_at,
    last_captured_at,
    frozen
  from channels;

create or replace view public_channel_events
with (security_invoker = true) as
  select
    e.id,
    ch.number as channel_number,
    e.event_type,
    e.broadcaster_id,
    e.previous_broadcaster_id,
    e.amount_cents,
    e.created_at
  from channel_events e
  join channels ch on ch.id = e.channel_id;

-- Invoker views need SELECT on referenced columns. Column grants, not table grants.
grant select (
  id,
  slug,
  name,
  tagline,
  website_url,
  x_handle,
  logo_url,
  status,
  created_at
) on broadcasters to anon, authenticated;

grant select (
  id,
  number,
  identity,
  owner_broadcaster_id,
  original_broadcaster_id,
  current_value_cents,
  next_capture_price_cents,
  capture_count,
  first_claimed_at,
  last_captured_at,
  frozen
) on channels to anon, authenticated;

grant select (
  id,
  channel_id,
  event_type,
  broadcaster_id,
  previous_broadcaster_id,
  amount_cents,
  created_at
) on channel_events to anon, authenticated;

-- RLS is row-level. These policies allow read of granted columns only.
-- No INSERT/UPDATE/DELETE policies for anon/authenticated.

drop policy if exists "anon_read_active_broadcasters" on broadcasters;
create policy "anon_read_active_broadcasters"
  on broadcasters
  for select
  to anon, authenticated
  using (status = 'active');

drop policy if exists "anon_read_channels" on channels;
create policy "anon_read_channels"
  on channels
  for select
  to anon, authenticated
  using (true);

drop policy if exists "anon_read_channel_events" on channel_events;
create policy "anon_read_channel_events"
  on channel_events
  for select
  to anon, authenticated
  using (true);

-- Keep writes and private tables locked.
revoke insert, update, delete on broadcasters from public, anon, authenticated;
revoke insert, update, delete on channels from public, anon, authenticated;
revoke insert, update, delete on channel_events from public, anon, authenticated;

revoke select (verified_email, stripe_customer_id, updated_at) on broadcasters from public, anon, authenticated;
revoke select (version, created_at, updated_at) on channels from public, anon, authenticated;
revoke select (
  stripe_payment_intent_id,
  stripe_checkout_session_id,
  channel_version_before,
  channel_version_after,
  terms_version,
  metadata
) on channel_events from public, anon, authenticated;

revoke all on table payment_attempts from public, anon, authenticated;
revoke all on table processed_stripe_events from public, anon, authenticated;
revoke all on table channel_stats from public, anon, authenticated;
revoke all on table app_settings from public, anon, authenticated;
revoke all on table blocked_domains from public, anon, authenticated;
revoke all on table admin_audit from public, anon, authenticated;

revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated;
revoke all on function refresh_network_leader(uuid) from public, anon, authenticated;
revoke all on function increment_channel_stat(uuid, bigint, bigint, bigint, bigint) from public, anon, authenticated;

grant select on public_broadcasters, public_channels, public_channel_events to anon, authenticated;
