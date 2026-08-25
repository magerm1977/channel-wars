-- Occupancy-scoped Visits Sent. Do not attribute a previous owner's
-- traffic to a new owner of the same channel. Lifetime totals stay on
-- the broadcaster who generated them.

create table if not exists channel_occupancy_stats (
  id uuid primary key default gen_random_uuid(),
  channel_id uuid not null references channels(id),
  broadcaster_id uuid not null references broadcasters(id),
  occupancy_started_at timestamptz not null,
  occupancy_ended_at timestamptz,
  capture_count int not null default 0,
  outbound_clicks bigint not null default 0,
  x_clicks bigint not null default 0,
  updated_at timestamptz not null default now(),
  check (occupancy_ended_at is null or occupancy_ended_at >= occupancy_started_at)
);

create unique index if not exists channel_occupancy_open_channel_uidx
  on channel_occupancy_stats (channel_id)
  where occupancy_ended_at is null;

create index if not exists channel_occupancy_broadcaster_idx
  on channel_occupancy_stats (broadcaster_id);

alter table channel_occupancy_stats enable row level security;

revoke all on table channel_occupancy_stats from public, anon, authenticated;

create or replace function rotate_channel_occupancy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if NEW.owner_broadcaster_id is not distinct from OLD.owner_broadcaster_id then
    return NEW;
  end if;

  update channel_occupancy_stats
    set occupancy_ended_at = coalesce(NEW.last_captured_at, now()),
        updated_at = now()
    where channel_id = NEW.id
      and occupancy_ended_at is null;

  if NEW.owner_broadcaster_id is not null then
    insert into channel_occupancy_stats (
      channel_id,
      broadcaster_id,
      occupancy_started_at,
      capture_count
    ) values (
      NEW.id,
      NEW.owner_broadcaster_id,
      coalesce(NEW.last_captured_at, now()),
      NEW.capture_count
    );
  end if;

  return NEW;
end;
$$;

drop trigger if exists channels_rotate_occupancy on channels;
create trigger channels_rotate_occupancy
  after update of owner_broadcaster_id on channels
  for each row
  execute procedure rotate_channel_occupancy();

create or replace function increment_occupancy_visit(
  p_channel_id uuid,
  p_outbound_clicks bigint default 0,
  p_x_clicks bigint default 0
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
  v_capture int;
  v_started timestamptz;
begin
  select owner_broadcaster_id,
         capture_count,
         coalesce(last_captured_at, first_claimed_at, now())
    into v_owner, v_capture, v_started
    from channels
    where id = p_channel_id;
  if v_owner is null then
    return;
  end if;

  update channel_occupancy_stats
    set occupancy_ended_at = now(),
        updated_at = now()
    where channel_id = p_channel_id
      and occupancy_ended_at is null
      and broadcaster_id is distinct from v_owner;

  insert into channel_occupancy_stats (
    channel_id,
    broadcaster_id,
    occupancy_started_at,
    capture_count,
    outbound_clicks,
    x_clicks
  ) values (
    p_channel_id,
    v_owner,
    v_started,
    v_capture,
    p_outbound_clicks,
    p_x_clicks
  )
  on conflict (channel_id) where occupancy_ended_at is null
  do update set
    outbound_clicks = channel_occupancy_stats.outbound_clicks + excluded.outbound_clicks,
    x_clicks = channel_occupancy_stats.x_clicks + excluded.x_clicks,
    updated_at = now();
end;
$$;

grant select, insert, update on table channel_occupancy_stats to service_role;

revoke all on function rotate_channel_occupancy() from public, anon, authenticated;
revoke all on function increment_occupancy_visit(uuid, bigint, bigint) from public, anon, authenticated;
grant execute on function increment_occupancy_visit(uuid, bigint, bigint) to service_role;

-- Attribute already-recorded channel totals to the current occupant only.
-- Previous owners cannot be reconstructed from channel_stats.
insert into channel_occupancy_stats (
  channel_id,
  broadcaster_id,
  occupancy_started_at,
  capture_count,
  outbound_clicks,
  x_clicks
)
select
  c.id,
  c.owner_broadcaster_id,
  coalesce(c.last_captured_at, c.first_claimed_at, now()),
  c.capture_count,
  coalesce(s.outbound_clicks, 0),
  coalesce(s.x_clicks, 0)
from channels c
left join channel_stats s on s.channel_id = c.id
where c.owner_broadcaster_id is not null
  and not exists (
    select 1
    from channel_occupancy_stats o
    where o.channel_id = c.id
      and o.occupancy_ended_at is null
  );
