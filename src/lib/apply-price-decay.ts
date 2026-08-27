import { getServiceClient } from "./supabase/admin";
import { decayedCapturePriceCents } from "./price-decay";
import { invalidatePublicStateCache } from "./public-cache";

type DecayRow = {
  id: string;
  number: number;
  capture_count: number;
  next_capture_price_cents: number;
  last_captured_at: string | null;
  frozen: boolean;
  version: number;
  owner_broadcaster_id: string | null;
};

/**
 * Apply due ladder price decays for all channels (69 rows). Safe to call on
 * public-state load and checkout — no cron required.
 */
export async function applyDuePriceDecays(nowMs = Date.now()): Promise<number> {
  const supabase = getServiceClient();
  const { data, error } = await supabase
    .from("channels")
    .select(
      "id, number, capture_count, next_capture_price_cents, last_captured_at, frozen, version, owner_broadcaster_id",
    )
    .gt("capture_count", 0)
    .gt("next_capture_price_cents", 500);

  if (error || !data?.length) {
    if (error) console.error("price decay select failed", error);
    return 0;
  }

  let changed = 0;
  for (const row of data as DecayRow[]) {
    const result = decayedCapturePriceCents({
      captureCount: row.capture_count,
      nextCapturePriceCents: row.next_capture_price_cents,
      lastCapturedAt: row.last_captured_at,
      frozen: row.frozen,
      nowMs,
    });
    if (!result.changed) continue;

    const { data: updated, error: updateError } = await supabase
      .from("channels")
      .update({
        next_capture_price_cents: result.nextCapturePriceCents,
        version: row.version + 1,
        updated_at: new Date(nowMs).toISOString(),
      })
      .eq("id", row.id)
      .eq("version", row.version)
      .select("id")
      .maybeSingle();

    if (updateError) {
      console.error("price decay update failed", updateError);
      continue;
    }
    if (!updated) continue;

    await supabase.from("channel_events").insert({
      channel_id: row.id,
      event_type: "admin_moderation",
      broadcaster_id: row.owner_broadcaster_id,
      amount_cents: result.nextCapturePriceCents,
      channel_version_before: row.version,
      channel_version_after: row.version + 1,
      metadata: {
        source: "price_decay",
        steps: result.stepsApplied,
        from_cents: row.next_capture_price_cents,
        to_cents: result.nextCapturePriceCents,
      },
    });
    changed += 1;
  }

  if (changed > 0) {
    invalidatePublicStateCache();
  }
  return changed;
}
