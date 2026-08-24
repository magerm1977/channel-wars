import { revalidatePath } from "next/cache";
import { determineNetworkLeader } from "./ranking";
import { nextCapturePriceCents } from "./pricing";
import { invalidatePublicStateCache } from "./public-cache";
import { getServiceClient } from "./supabase/admin";

export async function finalizePaidAttempt(params: {
  attemptId: string;
  stripeEventId: string;
  stripeEventType: string;
  paymentIntentId: string | null;
}) {
  const supabase = getServiceClient();
  const { data: attempt, error } = await supabase
    .from("payment_attempts")
    .select("id, channel_id, expected_version, channels(capture_count)")
    .eq("id", params.attemptId)
    .maybeSingle();

  if (error || !attempt) {
    return { status: "missing_attempt" as const };
  }

  const captureCount = (attempt.channels as { capture_count?: number } | null)?.capture_count ?? 0;
  const nextPrice = nextCapturePriceCents(captureCount + 1);

  const { data, error: rpcError } = await supabase.rpc("apply_capture", {
    p_attempt_id: params.attemptId,
    p_stripe_event_id: params.stripeEventId,
    p_stripe_event_type: params.stripeEventType,
    p_stripe_payment_intent_id: params.paymentIntentId,
    p_next_price_cents: nextPrice,
  });

  if (rpcError) {
    throw rpcError;
  }

  const result = data as {
    status: string;
    event_type?: string;
    channel_number?: number;
    previous_owner?: string | null;
    original_claim?: boolean;
  };

  if (result.status === "captured") {
    await refreshNetworkLeader();
    invalidatePublicStateCache();
    revalidatePath("/");
    revalidatePath("/api/public-state");
    if (result.channel_number) {
      revalidatePath(`/channel/${result.channel_number}`);
    }
  }

  return result;
}

async function refreshNetworkLeader() {
  const supabase = getServiceClient();
  const [{ data: channels }, { data: setting }] = await Promise.all([
    supabase
      .from("channels")
      .select("owner_broadcaster_id, current_value_cents, last_captured_at")
      .not("owner_broadcaster_id", "is", null),
    supabase.from("app_settings").select("value").eq("key", "network_leader").maybeSingle(),
  ]);

  const previous =
    (setting?.value as { broadcaster_id?: string | null } | null)?.broadcaster_id ?? null;
  const { leader } = determineNetworkLeader(
    (channels ?? []).map((row) => ({
      ownerId: row.owner_broadcaster_id as string,
      valueCents: row.current_value_cents,
      lastCapturedAt: row.last_captured_at,
    })),
    previous,
  );

  const nextId = leader?.broadcasterId ?? null;
  if (nextId === previous) return;

  await supabase.from("app_settings").upsert({
    key: "network_leader",
    value: { broadcaster_id: nextId },
    updated_at: new Date().toISOString(),
  });

  if (nextId) {
    await supabase.from("channel_events").insert({
      channel_id: (await supabase.from("channels").select("id").eq("number", 1).single()).data?.id,
      event_type: "leader_change",
      broadcaster_id: nextId,
      previous_broadcaster_id: previous,
      metadata: {
        channels_controlled: leader?.channelsControlled,
        total_value_cents: leader?.totalValueCents,
      },
    });
  }
}
