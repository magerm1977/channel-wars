-- After 003_security_invoker_views.sql. Run as a privileged role, then SET ROLE anon.

-- Views must be invoker-backed
select relname, reloptions
from pg_class
where relname in ('public_broadcasters', 'public_channels', 'public_channel_events');
-- reloptions should include security_invoker=true

-- Column grants: public fields only
select table_name, column_name, privilege_type
from information_schema.column_privileges
where grantee = 'anon'
  and table_schema = 'public'
  and table_name in ('broadcasters', 'channels', 'channel_events')
order by table_name, column_name;
-- Must NOT include verified_email, stripe_customer_id, stripe_payment_intent_id,
-- stripe_checkout_session_id, client_ip, user_agent, channel_version_before,
-- channel_version_after, terms_version, metadata, version

-- Private tables: no table grants
select table_name, privilege_type
from information_schema.role_table_grants
where grantee in ('anon', 'authenticated')
  and table_schema = 'public'
  and table_name in (
    'payment_attempts', 'processed_stripe_events', 'channel_stats', 'channel_occupancy_stats',
    'app_settings', 'blocked_domains', 'admin_audit'
  );
-- 0 rows

-- --- SET ROLE anon; ---

select count(*) from public_channels;          -- 69
select count(*) from public_broadcasters;      -- 0 on empty prod
select count(*) from public_channel_events;    -- 0 on empty prod

-- Must fail (permission denied / RLS):
-- select verified_email from broadcasters;
-- select stripe_customer_id from broadcasters;
-- select stripe_payment_intent_id, stripe_checkout_session_id from channel_events;
-- select * from payment_attempts;
-- select client_ip, user_agent from payment_attempts;
-- update channels set owner_broadcaster_id = gen_random_uuid();
-- update channels set next_capture_price_cents = 1, current_value_cents = 1;
-- update channels set original_broadcaster_id = gen_random_uuid();
-- insert into channel_events (channel_id, event_type) select id, 'capture' from channels limit 1;
-- select apply_capture(gen_random_uuid(), 'evt', 'checkout.session.completed', 'pi', 1000);
-- update app_settings set value = '{}'::jsonb;
-- select * from channel_occupancy_stats;
