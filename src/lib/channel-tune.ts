import { CHANNEL_COUNT, type ChannelNumber, parseChannelNumber } from "./channel-identities";
import type { PublicChannel, PublicState } from "./types";

export function wrapChannelNumber(next: number): ChannelNumber {
  const wrapped = ((((next - 1) % CHANNEL_COUNT) + CHANNEL_COUNT) % CHANNEL_COUNT) + 1;
  return wrapped as ChannelNumber;
}

export function nextChannelNumber(current: number): ChannelNumber {
  return wrapChannelNumber(current + 1);
}

export function previousChannelNumber(current: number): ChannelNumber {
  return wrapChannelNumber(current - 1);
}

export function channelFromPathname(pathname: string, search = ""): ChannelNumber | null {
  const channelMatch = pathname.match(/^\/channel\/([^/]+)\/?$/);
  if (channelMatch) return parseChannelNumber(channelMatch[1]);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return parseChannelNumber(params.get("ch") ?? "");
}

function isOnAir(channel: PublicChannel): boolean {
  return Boolean(channel.owner) && !channel.frozen;
}

/**
 * Auto-tune target for anonymous `/` with no `?ch=`.
 * Prefer a Network Leader occupancy; else the lowest live channel number; else CH1.
 */
export function landingChannelNumber(
  state: Pick<PublicState, "channels" | "leader">,
): ChannelNumber {
  const live = state.channels.filter(isOnAir);
  const leaderId = state.leader?.broadcaster.id;
  if (leaderId) {
    const leaderOwned = live.filter((channel) => channel.owner?.id === leaderId);
    if (leaderOwned.length > 0) {
      leaderOwned.sort((a, b) => {
        if (b.currentValueCents !== a.currentValueCents) {
          return b.currentValueCents - a.currentValueCents;
        }
        return a.number - b.number;
      });
      return leaderOwned[0].number as ChannelNumber;
    }
  }
  if (live.length > 0) {
    return Math.min(...live.map((channel) => channel.number)) as ChannelNumber;
  }
  return 1 as ChannelNumber;
}
