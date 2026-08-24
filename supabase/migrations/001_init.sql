-- Channel Wars V1 schema
-- Empty production: 69 unclaimed channels, no fake advertisers.
-- Public clients may SELECT sanitized views only. Service role performs writes.
-- apply_capture is the only ownership transition path.

create extension if not exists "pgcrypto";

create table if not exists broadcasters (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null check (char_length(name) between 2 and 40),
  tagline text check (tagline is null or char_length(tagline) <= 80),
  website_url text,
  x_handle text,
  logo_url text,
  verified_email text not null,
  stripe_customer_id text,
  status text not null default 'active' check (status in ('active', 'disabled', 'removed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists channels (
  id uuid primary key default gen_random_uuid(),
  number int not null unique check (number between 1 and 69),
  identity text not null,
  owner_broadcaster_id uuid references broadcasters(id),
  original_broadcaster_id uuid references broadcasters(id),
  current_value_cents int not null default 0 check (current_value_cents >= 0),
  next_capture_price_cents int not null default 500 check (next_capture_price_cents >= 500),
  capture_count int not null default 0 check (capture_count >= 0),
  version int not null default 0 check (version >= 0),
  first_claimed_at timestamptz,
  last_captured_at timestamptz,
  frozen boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists channel_events (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references channels(id),
  event_type text not null check (event_type in (
    'original_claim',
    'capture',
    'counterattack',
    'leader_change',
    'refund_conflict',
    'admin_freeze',
    'admin_moderation'
  )),
  broadcaster_id uuid references broadcasters(id),
  previous_broadcaster_id uuid references broadcasters(id),
  amount_cents int,
  stripe_payment_intent_id text,
  stripe_checkout_session_id text,
  channel_version_before int,
  channel_version_after int,
  terms_version text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists channel_events_channel_created_idx
  on channel_events (channel_id, created_at desc);

create table if not exists payment_attempts (
  id uuid primary key default gen_random_uuid(),
  broadcaster_id uuid not null references broadcasters(id),
  channel_id uuid not null references channels(id),
  expected_version int not null,
  expected_price_cents int not null,
  stripe_checkout_session_id text unique,
  stripe_payment_intent_id text,
  terms_version text not null,
  terms_accepted_at timestamptz not null,
  client_ip text,
  user_agent text,
  status text not null default 'pending' check (status in (
    'pending',
    'checkout_created',
    'captured',
    'conflict_refund',
    'failed',
    'expired'
  )),
  created_at timestamptz not null default now(),
  finalized_at timestamptz
);

create table if not exists processed_stripe_events (
  id text primary key,
  type text not null,
  processed_at timestamptz not null default now()
);

create table if not exists channel_stats (
  channel_id uuid primary key references channels(id),
  impressions bigint not null default 0,
  outbound_clicks bigint not null default 0,
  x_clicks bigint not null default 0,
  page_views bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists blocked_domains (
  domain text primary key,
  reason text,
  created_at timestamptz not null default now()
);

create table if not exists admin_audit (
  id uuid primary key default gen_random_uuid(),
  action text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

insert into app_settings (key, value) values
  ('purchases_paused', '{"enabled": false}'::jsonb),
  ('claims_paused', '{"enabled": false}'::jsonb),
  ('captures_paused', '{"enabled": false}'::jsonb),
  ('read_only', '{"enabled": false}'::jsonb),
  ('network_leader', '{"broadcaster_id": null}'::jsonb)
on conflict (key) do nothing;

-- Keep in lockstep with src/lib/channel-identities.ts
do $$
declare
  identities text[] := array[
    'THE ORIGINAL','THE SEQUEL','THE VCR','THE FOURTH','HIGH FIVE','SIX PACK','LUCKY SEVEN','INFINITY','CLOUD NINE','PERFECT TEN',
    'TURN IT UP','THE DOZEN','THE CURSED','FORTNIGHT','QUARTER HOUR','SWEET SIXTEEN','MAGAZINE','LEGAL','LATE SHOW','SCORE',
    'BLACKJACK','DOUBLE TWO','THE ENIGMA','ALL DAY','QUARTER','ALPHABET','THE CLUB','DAYS','LEAP YEAR','PRIME TIME',
    'CALENDAR','32-BIT','LONG PLAY','STUDIO','MM','TRIPLE DOZEN','PRIME CUT','TEST PATTERN','STEPS','FORTY WINKS',
    'THE LOCAL','THE ANSWER','THE MIX','BACKBONE','SIDE A','TWO DOZEN','THE AGENT','THE SET','SEVEN SQUARED','HALF CENTURY',
    'CLASSIFIED','THE DECK','THE WEEK','STUDIO HOUR','NIGHT OWL','THE FIFTIES','THE VARIETY','FIFTY-ATE','MINUTE','THE HOUR',
    'THE EXIT','THE ROUTE','ENDGAME','64-BIT','OVERTIME','EXECUTE','SIX SEVEN','ALMOST NICE','NICE'
  ];
  i int;
  cid uuid;
begin
  if array_length(identities, 1) <> 69 then
    raise exception 'channel identity seed must contain 69 names';
  end if;
  for i in 1..69 loop
    insert into channels (
      number, identity, owner_broadcaster_id, original_broadcaster_id,
      current_value_cents, next_capture_price_cents, capture_count, version, frozen
    )
    values (i, identities[i], null, null, 0, 500, 0, 0, false)
    on conflict (number) do nothing
    returning id into cid;
    if cid is not null then
      insert into channel_stats (channel_id) values (cid);
    end if;
  end loop;
end $$;

create or replace function increment_channel_stat(
  p_channel_id uuid,
  p_impressions bigint default 0,
  p_outbound_clicks bigint default 0,
  p_x_clicks bigint default 0,
  p_page_views bigint default 0
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into channel_stats (channel_id, impressions, outbound_clicks, x_clicks, page_views)
  values (p_channel_id, p_impressions, p_outbound_clicks, p_x_clicks, p_page_views)
  on conflict (channel_id) do update set
    impressions = channel_stats.impressions + excluded.impressions,
    outbound_clicks = channel_stats.outbound_clicks + excluded.outbound_clicks,
    x_clicks = channel_stats.x_clicks + excluded.x_clicks,
    page_views = channel_stats.page_views + excluded.page_views,
    updated_at = now();
end;
$$;

-- Authoritative Network Leader. Browsers cannot write this key.
-- Qualifying bar: 2+ channels. Then most channels, then highest combined value.
-- True tie: keep incumbent, else earliest standing, else broadcaster id.
create or replace function refresh_network_leader(p_event_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev uuid;
  v_next uuid;
  v_top_channels int;
  v_top_value bigint;
begin
  select nullif(value->>'broadcaster_id', '')::uuid
    into v_prev
    from app_settings
    where key = 'network_leader';

  select s.channels_controlled, s.total_value_cents
    into v_top_channels, v_top_value
  from (
    select
      owner_broadcaster_id,
      count(*)::int as channels_controlled,
      sum(current_value_cents)::bigint as total_value_cents
    from channels
    where owner_broadcaster_id is not null
    group by owner_broadcaster_id
    having count(*) >= 2
    order by count(*) desc, sum(current_value_cents) desc, max(last_captured_at) asc nulls last, owner_broadcaster_id asc
    limit 1
  ) s;

  if v_top_channels is null then
    v_next := null;
  else
    select t.owner_broadcaster_id
      into v_next
    from (
      select
        owner_broadcaster_id,
        count(*)::int as channels_controlled,
        sum(current_value_cents)::bigint as total_value_cents
      from channels
      where owner_broadcaster_id is not null
      group by owner_broadcaster_id
      having count(*) >= 2
    ) t
    where t.channels_controlled = v_top_channels
      and t.total_value_cents = v_top_value
      and v_prev is not null
      and t.owner_broadcaster_id = v_prev
    limit 1;

    if v_next is null then
      select s.owner_broadcaster_id
        into v_next
      from (
        select
          owner_broadcaster_id,
          count(*)::int as channels_controlled,
          sum(current_value_cents)::bigint as total_value_cents
        from channels
        where owner_broadcaster_id is not null
        group by owner_broadcaster_id
        having count(*) >= 2
        order by count(*) desc, sum(current_value_cents) desc, max(last_captured_at) asc nulls last, owner_broadcaster_id asc
        limit 1
      ) s;
    end if;
  end if;

  if v_next is not distinct from v_prev then
    return;
  end if;

  insert into app_settings (key, value, updated_at)
  values ('network_leader', jsonb_build_object('broadcaster_id', v_next), now())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = now();

  insert into channel_events (
    channel_id, event_type, broadcaster_id, previous_broadcaster_id, metadata
  ) values (
    p_event_channel_id,
    'leader_change',
    v_next,
    v_prev,
    jsonb_build_object('source', 'apply_capture')
  );
end;
$$;

create or replace function apply_capture(
  p_attempt_id uuid,
  p_stripe_event_id text,
  p_stripe_event_type text,
  p_stripe_payment_intent_id text,
  p_next_price_cents int
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_attempt payment_attempts%rowtype;
  v_channel channels%rowtype;
  v_inserted int;
  v_event_type text;
  v_original boolean;
begin
  insert into processed_stripe_events (id, type)
  values (p_stripe_event_id, p_stripe_event_type)
  on conflict (id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('status', 'duplicate_event');
  end if;

  select * into v_attempt from payment_attempts where id = p_attempt_id for update;
  if not found then
    return jsonb_build_object('status', 'missing_attempt');
  end if;

  if v_attempt.status in ('captured', 'conflict_refund', 'failed') then
    return jsonb_build_object('status', 'already_finalized', 'attempt_status', v_attempt.status);
  end if;

  select * into v_channel from channels where id = v_attempt.channel_id for update;

  if v_channel.frozen
     or v_channel.version <> v_attempt.expected_version
     or v_channel.next_capture_price_cents <> v_attempt.expected_price_cents then
    update payment_attempts
      set status = 'conflict_refund',
          stripe_payment_intent_id = coalesce(p_stripe_payment_intent_id, stripe_payment_intent_id),
          finalized_at = now()
      where id = v_attempt.id;

    insert into channel_events (
      channel_id, event_type, broadcaster_id, previous_broadcaster_id, amount_cents,
      stripe_payment_intent_id, stripe_checkout_session_id, channel_version_before,
      channel_version_after, terms_version
    ) values (
      v_channel.id, 'refund_conflict', v_attempt.broadcaster_id, v_channel.owner_broadcaster_id,
      v_attempt.expected_price_cents, p_stripe_payment_intent_id, v_attempt.stripe_checkout_session_id,
      v_channel.version, v_channel.version, v_attempt.terms_version
    );

    return jsonb_build_object(
      'status', 'conflict',
      'channel_number', v_channel.number,
      'current_version', v_channel.version
    );
  end if;

  v_original := v_channel.original_broadcaster_id is null;
  if v_original then
    v_event_type := 'original_claim';
  elsif v_channel.owner_broadcaster_id is not null
        and v_channel.owner_broadcaster_id <> v_attempt.broadcaster_id then
    v_event_type := 'counterattack';
  else
    v_event_type := 'capture';
  end if;

  update channels
    set owner_broadcaster_id = v_attempt.broadcaster_id,
        original_broadcaster_id = coalesce(original_broadcaster_id, v_attempt.broadcaster_id),
        current_value_cents = v_attempt.expected_price_cents,
        next_capture_price_cents = p_next_price_cents,
        capture_count = capture_count + 1,
        version = version + 1,
        first_claimed_at = coalesce(first_claimed_at, now()),
        last_captured_at = now(),
        updated_at = now()
    where id = v_channel.id
      and version = v_attempt.expected_version;

  if not found then
    update payment_attempts
      set status = 'conflict_refund', finalized_at = now()
      where id = v_attempt.id;
    return jsonb_build_object('status', 'conflict', 'reason', 'version_changed');
  end if;

  update payment_attempts
    set status = 'captured',
        stripe_payment_intent_id = coalesce(p_stripe_payment_intent_id, stripe_payment_intent_id),
        finalized_at = now()
    where id = v_attempt.id;

  insert into channel_events (
    channel_id, event_type, broadcaster_id, previous_broadcaster_id, amount_cents,
    stripe_payment_intent_id, stripe_checkout_session_id, channel_version_before,
    channel_version_after, terms_version
  ) values (
    v_channel.id, v_event_type, v_attempt.broadcaster_id, v_channel.owner_broadcaster_id,
    v_attempt.expected_price_cents, p_stripe_payment_intent_id, v_attempt.stripe_checkout_session_id,
    v_channel.version, v_channel.version + 1, v_attempt.terms_version
  );

  perform refresh_network_leader(v_channel.id);

  return jsonb_build_object(
    'status', 'captured',
    'event_type', v_event_type,
    'channel_number', v_channel.number,
    'previous_owner', v_channel.owner_broadcaster_id,
    'original_claim', v_original,
    'version_after', v_channel.version + 1
  );
end;
$$;

-- Views run as owner so anon can read sanitized columns without table SELECT.
create or replace view public_broadcasters
with (security_invoker = false) as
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
with (security_invoker = false) as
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
with (security_invoker = false) as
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

alter table broadcasters enable row level security;
alter table channels enable row level security;
alter table channel_events enable row level security;
alter table payment_attempts enable row level security;
alter table processed_stripe_events enable row level security;
alter table channel_stats enable row level security;
alter table app_settings enable row level security;
alter table blocked_domains enable row level security;
alter table admin_audit enable row level security;

-- No INSERT/UPDATE/DELETE policies for anon or authenticated.
-- No SELECT policies on raw tables. channel_stats stays private (no public view).

revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated;
revoke all on function refresh_network_leader(uuid) from public, anon, authenticated;
revoke all on function increment_channel_stat(uuid, bigint, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function apply_capture(uuid, text, text, text, int) to service_role;
grant execute on function refresh_network_leader(uuid) to service_role;
grant execute on function increment_channel_stat(uuid, bigint, bigint, bigint, bigint) to service_role;

revoke all on table broadcasters from public, anon, authenticated;
revoke all on table channels from public, anon, authenticated;
revoke all on table channel_events from public, anon, authenticated;
revoke all on table payment_attempts from public, anon, authenticated;
revoke all on table processed_stripe_events from public, anon, authenticated;
revoke all on table channel_stats from public, anon, authenticated;
revoke all on table app_settings from public, anon, authenticated;
revoke all on table blocked_domains from public, anon, authenticated;
revoke all on table admin_audit from public, anon, authenticated;

grant usage on schema public to anon, authenticated;
grant select on public_broadcasters, public_channels, public_channel_events to anon, authenticated;
