import { revalidatePath } from "next/cache";
import { fillBroadcasterLogoIfMissing } from "./logo-discover";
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
    .select("id, channel_id, broadcaster_id, expected_version, channels(capture_count)")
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
    attempt_status?: string;
  };

  if (result.status === "captured") {
    const revalidatePublic = () => {
      invalidatePublicStateCache();
      revalidatePath("/");
      revalidatePath("/api/public-state");
      if (result.channel_number) {
        revalidatePath(`/channel/${result.channel_number}`);
      }
    };
    revalidatePublic();
    const broadcasterId = (attempt as { broadcaster_id?: string }).broadcaster_id;
    if (broadcasterId) {
      const discovery = fillBroadcasterLogoIfMissing(broadcasterId)
        .then((updated) => {
          if (updated) revalidatePublic();
        })
        .catch(() => undefined);
      await Promise.race([
        discovery,
        new Promise<void>((resolve) => setTimeout(resolve, 3000)),
      ]);
    }
  }

  return result;
}
