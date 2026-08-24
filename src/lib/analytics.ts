import { impressionAnalyticsEnabled, analyticsEnabled, resolveAppMode } from "./ops";
import { appConfig, isDemoMode } from "./config";
import { getServiceClient } from "./supabase/admin";

export type StatKind = "impressions" | "outbound_clicks" | "x_clicks" | "page_views";

const buffer = new Map<string, number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function key(channelNumber: number, kind: StatKind) {
  return `${channelNumber}:${kind}`;
}

function shouldRecord(kind: StatKind): boolean {
  if (kind === "impressions" || kind === "page_views") {
    if (!impressionAnalyticsEnabled()) return false;
    return Math.random() < appConfig().analyticsImpressionSample;
  }
  return analyticsEnabled();
}

export function bufferStat(channelNumber: number, kind: StatKind, amount = 1) {
  try {
    if (!shouldRecord(kind)) return;
    const k = key(channelNumber, kind);
    buffer.set(k, (buffer.get(k) ?? 0) + amount);
    if (!flushTimer) {
      const delay = resolveAppMode() === "normal" ? 4000 : 15000;
      flushTimer = setTimeout(() => {
        flushTimer = null;
        void flushStats();
      }, delay);
    }
  } catch {
    // Analytics must never affect the product.
  }
}

export async function flushStats() {
  try {
    if (isDemoMode() || buffer.size === 0 || !analyticsEnabled()) {
      buffer.clear();
      return;
    }

    const entries = [...buffer.entries()];
    buffer.clear();
    const supabase = getServiceClient();

    for (const [k, amount] of entries) {
      const [channelRaw, kind] = k.split(":") as [string, StatKind];
      const channelNumber = Number(channelRaw);
      const { data: channel } = await supabase
        .from("channels")
        .select("id")
        .eq("number", channelNumber)
        .maybeSingle();
      if (!channel) continue;

      await supabase.rpc("increment_channel_stat", {
        p_channel_id: channel.id,
        p_impressions: kind === "impressions" ? amount : 0,
        p_outbound_clicks: kind === "outbound_clicks" ? amount : 0,
        p_x_clicks: kind === "x_clicks" ? amount : 0,
        p_page_views: kind === "page_views" ? amount : 0,
      });
    }
  } catch (error) {
    console.error("analytics flush failed", error);
  }
}
