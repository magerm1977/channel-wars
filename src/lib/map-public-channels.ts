import { CHANNEL_IDENTITIES } from "./channel-identities";
import type { PublicBroadcaster, PublicChannel } from "./types";

export type PublicChannelRow = {
  number: number;
  identity?: string;
  owner_broadcaster_id: string | null;
  original_broadcaster_id: string | null;
  current_value_cents: number;
  next_capture_price_cents: number;
  capture_count: number;
  first_claimed_at: string | null;
  last_captured_at: string | null;
  frozen: boolean;
};

function cloneOwner(owner: PublicBroadcaster): PublicBroadcaster {
  return { ...owner };
}

export function mapPublicChannels(
  channelRows: PublicChannelRow[],
  broadcasters: Map<string, PublicBroadcaster>,
  visitsByChannel: Map<number, number> = new Map(),
): PublicChannel[] {
  return channelRows.map((row) => {
    const ownerId = row.owner_broadcaster_id ? String(row.owner_broadcaster_id) : null;
    const originalId = row.original_broadcaster_id
      ? String(row.original_broadcaster_id)
      : null;
    const owner = ownerId ? (broadcasters.get(ownerId) ?? null) : null;
    const original = originalId ? (broadcasters.get(originalId) ?? null) : null;
    const number = row.number as keyof typeof CHANNEL_IDENTITIES;
    return {
      number: row.number,
      identity: CHANNEL_IDENTITIES[number] ?? row.identity ?? `CH${row.number}`,
      owner: owner ? cloneOwner(owner) : null,
      original: original
        ? { id: original.id, slug: original.slug, name: original.name }
        : null,
      currentValueCents: row.current_value_cents,
      nextCapturePriceCents: row.next_capture_price_cents,
      captureCount: row.capture_count,
      visitsSent: visitsByChannel.get(row.number) ?? 0,
      firstClaimedAt: row.first_claimed_at,
      lastCapturedAt: row.last_captured_at,
      frozen: row.frozen,
    };
  });
}
