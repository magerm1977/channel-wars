-- CHANNEL WARS PRELAUNCH RESET — READ-ONLY VERIFICATION
-- Run after supabase/reset_prelaunch_test_data.sql.
-- Does not write. Does not drop objects.

-- Expected: 69
select count(*) as channels from channels;

-- Expected: 0
select count(*) as owned_channels
from channels
where owner_broadcaster_id is not null;

-- Expected: 0
select count(*) as original_channels
from channels
where original_broadcaster_id is not null;

-- Expected: 0
select count(*) as broadcasters from broadcasters;

-- Expected: 0
select count(*) as payment_attempts from payment_attempts;

-- Expected: 0
select count(*) as channel_events from channel_events;

-- Expected: 0
select count(*) as stripe_events from processed_stripe_events;

-- Expected: 0  (004 occupancy table)
select count(*) as occupancy_rows from channel_occupancy_stats;

-- Expected: 69 rows, all counters 0
select
  count(*) as channel_stats_rows,
  coalesce(sum(impressions), 0) as impressions,
  coalesce(sum(outbound_clicks), 0) as outbound_clicks,
  coalesce(sum(x_clicks), 0) as x_clicks,
  coalesce(sum(page_views), 0) as page_views
from channel_stats;

-- Expected: {"broadcaster_id": null}
select value
from app_settings
where key = 'network_leader';

-- Kill switches must still exist (enabled state is not asserted here)
select key, value
from app_settings
where key in (
  'purchases_paused',
  'claims_paused',
  'captures_paused',
  'read_only',
  'network_leader'
)
order by key;

-- Sample channels: all unclaimed, $5 next price, version 0, unfrozen
select
  number,
  identity,
  owner_broadcaster_id,
  original_broadcaster_id,
  current_value_cents,
  next_capture_price_cents,
  capture_count,
  version,
  first_claimed_at,
  last_captured_at,
  frozen
from channels
where number in (1, 2, 3, 4, 42, 67, 68, 69)
order by number;

-- Expected: all null when 005 is applied
select number, held_since
from channels
where number in (1, 2, 3, 4, 42, 67, 68, 69)
order by number;

-- No test brand names should remain
select id, slug, name
from broadcasters
where name ilike '%coachframe%'
   or name ilike '%sparrow%'
   or slug ilike '%coachframe%'
   or slug ilike '%sparrow%';

-- Logos bucket must still exist. Object list should be empty after Storage cleanup.
select id, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'logos';

select name, created_at, metadata->>'mimetype' as mime
from storage.objects
where bucket_id = 'logos'
order by name;
