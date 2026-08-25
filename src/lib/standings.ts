import { determineNetworkLeader, rankChannelsByValue } from "./ranking";
import type { PublicBroadcaster, PublicState } from "./types";

export function applyStandings(
  state: PublicState,
  previousLeaderId: string | null = state.leader?.broadcaster.id ?? null,
  lifetimeVisitsByBroadcaster: Map<string, number> = new Map(),
): PublicState {
  const owned = state.channels.filter((channel) => channel.owner);
  const snapshots = owned.map((channel) => ({
    ownerId: channel.owner!.id,
    valueCents: channel.currentValueCents,
    lastCapturedAt: channel.lastCapturedAt,
  }));
  const { leader, ranks } = determineNetworkLeader(snapshots, previousLeaderId);

  const broadcasters = new Map<string, PublicBroadcaster>();
  for (const channel of owned) {
    if (channel.owner) broadcasters.set(channel.owner.id, channel.owner);
  }

  const originalClaimed = state.channels.filter((channel) => channel.original).length;

  return {
    ...state,
    originalClaimed,
    originalRemaining: Math.max(0, state.channels.length - originalClaimed),
    originalsComplete: originalClaimed >= state.channels.length,
    leader: leader
      ? {
          broadcaster: broadcasters.get(leader.broadcasterId) ?? {
            id: leader.broadcasterId,
            slug: leader.broadcasterId,
            name: leader.broadcasterId,
            tagline: null,
            hasWebsite: false,
            hasX: false,
            xHandle: null,
            logoUrl: null,
            websiteHost: null,
          },
          channelsControlled: leader.channelsControlled,
          totalValueCents: leader.totalValueCents,
        }
      : null,
    broadcasterRanks: ranks
      .map((rank, index) => {
        const broadcaster = broadcasters.get(rank.broadcasterId);
        if (!broadcaster) return null;
        return {
          rank: index + 1,
          broadcaster,
          channelsControlled: rank.channelsControlled,
          totalValueCents: rank.totalValueCents,
          visitsSent:
            lifetimeVisitsByBroadcaster.get(rank.broadcasterId) ??
            owned
              .filter((channel) => channel.owner?.id === rank.broadcasterId)
              .reduce((sum, channel) => sum + channel.visitsSent, 0),
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row)),
    channelRanks: rankChannelsByValue(
      state.channels.map((channel) => ({
        number: channel.number,
        identity: channel.identity,
        valueCents: channel.currentValueCents,
      })),
    )
      .slice(0, 8)
      .map((row, index) => ({
        rank: index + 1,
        number: row.number,
        identity: row.identity,
        valueCents: row.valueCents,
      })),
  };
}

export function brandInitials(name: string): string {
  const parts = name.trim().split(/[\s_-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  const caps = name.replace(/[^A-Za-z]/g, "").match(/[A-Z]/g);
  if (caps && caps.length >= 2) return `${caps[0]}${caps[1]}`;
  return name.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "CW";
}
