-- Webhook reliability: do not consume Stripe event IDs before the payment
-- attempt exists, and persist conflict-refund Stripe IDs for safe retries.
-- Does not change capture winner rules, prices, or occupancy.

alter table payment_attempts
  add column if not exists stripe_refund_id text;

comment on column payment_attempts.stripe_refund_id is
  'Stripe Refund id after a conflict refund. Null until refunds.create succeeds. Used so webhook retries can skip a completed refund while still retrying a failed one.';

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
  select * into v_attempt from payment_attempts where id = p_attempt_id for update;
  if not found then
    return jsonb_build_object('status', 'missing_attempt');
  end if;

  insert into processed_stripe_events (id, type)
  values (p_stripe_event_id, p_stripe_event_type)
  on conflict (id) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object(
      'status', 'duplicate_event',
      'attempt_status', v_attempt.status,
      'stripe_refund_id', v_attempt.stripe_refund_id
    );
  end if;

  if v_attempt.status in ('captured', 'conflict_refund', 'failed') then
    return jsonb_build_object(
      'status', 'already_finalized',
      'attempt_status', v_attempt.status,
      'stripe_refund_id', v_attempt.stripe_refund_id
    );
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
      'current_version', v_channel.version,
      'attempt_status', 'conflict_refund',
      'stripe_refund_id', v_attempt.stripe_refund_id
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
        held_since = now(),
        updated_at = now()
    where id = v_channel.id
      and version = v_attempt.expected_version;

  if not found then
    update payment_attempts
      set status = 'conflict_refund', finalized_at = now()
      where id = v_attempt.id;
    return jsonb_build_object(
      'status', 'conflict',
      'reason', 'version_changed',
      'attempt_status', 'conflict_refund',
      'stripe_refund_id', v_attempt.stripe_refund_id
    );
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

revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated;
grant execute on function apply_capture(uuid, text, text, text, int) to service_role;
