-- Run in the Supabase SQL editor AFTER 001_init.sql and 002_storage.sql.
-- Expected production-empty results are noted in comments.

-- Seed
select count(*) as channel_count from channels; -- 69
select count(*) as owned_channels from channels where owner_broadcaster_id is not null; -- 0
select count(*) as broadcaster_count from broadcasters; -- 0
select count(*) as payment_attempts from payment_attempts; -- 0
select count(*) as channel_events from channel_events; -- 0

select number, identity, next_capture_price_cents, current_value_cents, capture_count, version, frozen
from channels
where number in (1, 42, 67, 68, 69)
order by number;
-- 1 THE ORIGINAL 500 0 0 0 false
-- 42 THE ANSWER 500 0 0 0 false
-- 67 SIX SEVEN 500 0 0 0 false
-- 68 ALMOST NICE 500 0 0 0 false
-- 69 NICE 500 0 0 0 false

select value from app_settings where key = 'network_leader';
-- {"broadcaster_id": null}

-- Privileges: anon must not have table SELECT/WRITE
select table_name, privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'authenticated')
  and table_schema = 'public'
  and table_name in (
    'broadcasters', 'channels', 'channel_events', 'payment_attempts',
    'processed_stripe_events', 'channel_stats', 'channel_occupancy_stats', 'app_settings',
    'blocked_domains', 'admin_audit'
  );
-- 0 rows

select table_name, privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'authenticated')
  and table_schema = 'public'
  and table_name in ('public_channels', 'public_broadcasters', 'public_channel_events');
-- SELECT only

select p.proname
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('apply_capture', 'refresh_network_leader', 'increment_channel_stat', 'increment_occupancy_visit')
  and has_function_privilege('anon', p.oid, 'EXECUTE');
-- 0 rows

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'logos';
-- public true, 1000000, png/jpeg/webp, no svg
