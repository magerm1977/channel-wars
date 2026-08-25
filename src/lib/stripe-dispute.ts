import type Stripe from "stripe";
import { shouldFreezeForDispute } from "./checkout-authority";
import { getServiceClient } from "./supabase/admin";

/**
 * Record a Stripe dispute without rolling back later legitimate owners.
 * Freeze the channel only if the disputed buyer still occupies it.
 */
export async function recordStripeDispute(event: Stripe.Event): Promise<{ received: true }> {
  const dispute = event.data.object as Stripe.Dispute;
  const paymentIntentId =
    typeof dispute.payment_intent === "string"
      ? dispute.payment_intent
      : dispute.payment_intent?.id ?? null;

  const supabase = getServiceClient();
  const { data: inserted } = await supabase
    .from("processed_stripe_events")
    .insert({ id: event.id, type: event.type })
    .select("id")
    .maybeSingle();

  if (!inserted) {
    return { received: true };
  }

  const { data: attempt } = paymentIntentId
    ? await supabase
        .from("payment_attempts")
        .select("id, broadcaster_id, channel_id, status")
        .eq("stripe_payment_intent_id", paymentIntentId)
        .maybeSingle()
    : { data: null };

  await supabase.from("admin_audit").insert({
    action: "stripe_dispute_created",
    payload: {
      stripe_event_id: event.id,
      dispute_id: dispute.id,
      payment_intent_id: paymentIntentId,
      amount: dispute.amount,
      reason: dispute.reason,
      payment_attempt_id: attempt?.id ?? null,
      broadcaster_id: attempt?.broadcaster_id ?? null,
      channel_id: attempt?.channel_id ?? null,
    },
  });

  if (!attempt?.channel_id || !attempt.broadcaster_id) {
    return { received: true };
  }

  const { data: channel } = await supabase
    .from("channels")
    .select("id, number, owner_broadcaster_id")
    .eq("id", attempt.channel_id)
    .maybeSingle();

  const freeze = shouldFreezeForDispute({
    currentOwnerId: channel?.owner_broadcaster_id ?? null,
    disputedBroadcasterId: attempt.broadcaster_id,
  });

  if (freeze && channel) {
    await supabase.from("channels").update({ frozen: true, updated_at: new Date().toISOString() }).eq("id", channel.id);
  }

  await supabase.from("channel_events").insert({
    channel_id: attempt.channel_id,
    event_type: "admin_moderation",
    broadcaster_id: attempt.broadcaster_id,
    metadata: {
      source: "stripe_dispute",
      dispute_id: dispute.id,
      froze_current_occupancy: freeze,
    },
  });

  return { received: true };
}
