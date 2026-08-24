export const NETWORK_LEADER_MIN_CHANNELS = 2;
export const TOTAL_CHANNELS = 69;

export type OwnedChannelSnapshot = {
  ownerId: string;
  valueCents: number;
  lastCapturedAt: string | null;
};

export type BroadcasterRank = {
  broadcasterId: string;
  channelsControlled: number;
  totalValueCents: number;
  standingReachedAt: string | null;
};

export type NetworkLeaderResult = {
  leader: BroadcasterRank | null;
  ranks: BroadcasterRank[];
};

function standingReachedAt(owned: OwnedChannelSnapshot[]): string | null {
  const times = owned
    .map((c) => c.lastCapturedAt)
    .filter((t): t is string => Boolean(t))
    .sort();
  if (times.length === 0) return null;
  return times[times.length - 1];
}

export function rankBroadcasters(
  channels: OwnedChannelSnapshot[],
): BroadcasterRank[] {
  const byOwner = new Map<string, OwnedChannelSnapshot[]>();
  for (const channel of channels) {
    const list = byOwner.get(channel.ownerId) ?? [];
    list.push(channel);
    byOwner.set(channel.ownerId, list);
  }

  const ranks: BroadcasterRank[] = [];
  for (const [broadcasterId, owned] of byOwner) {
    ranks.push({
      broadcasterId,
      channelsControlled: owned.length,
      totalValueCents: owned.reduce((sum, c) => sum + c.valueCents, 0),
      standingReachedAt: standingReachedAt(owned),
    });
  }

  ranks.sort(compareBroadcasterRanks);
  return ranks;
}

export function compareBroadcasterRanks(a: BroadcasterRank, b: BroadcasterRank): number {
  if (b.channelsControlled !== a.channelsControlled) {
    return b.channelsControlled - a.channelsControlled;
  }
  if (b.totalValueCents !== a.totalValueCents) {
    return b.totalValueCents - a.totalValueCents;
  }
  if (a.standingReachedAt && b.standingReachedAt) {
    if (a.standingReachedAt !== b.standingReachedAt) {
      return a.standingReachedAt.localeCompare(b.standingReachedAt);
    }
  } else if (a.standingReachedAt) {
    return -1;
  } else if (b.standingReachedAt) {
    return 1;
  }
  return a.broadcasterId.localeCompare(b.broadcasterId);
}

export function determineNetworkLeader(
  channels: OwnedChannelSnapshot[],
  previousLeaderId: string | null = null,
): NetworkLeaderResult {
  const ranks = rankBroadcasters(channels);
  const qualified = ranks.filter(
    (r) => r.channelsControlled >= NETWORK_LEADER_MIN_CHANNELS,
  );

  if (qualified.length === 0) {
    return { leader: null, ranks };
  }

  const top = qualified[0];
  const tiedForFirst = qualified.filter(
    (r) =>
      r.channelsControlled === top.channelsControlled &&
      r.totalValueCents === top.totalValueCents,
  );

  if (previousLeaderId) {
    const incumbent = tiedForFirst.find((r) => r.broadcasterId === previousLeaderId);
    if (incumbent) {
      return { leader: incumbent, ranks };
    }
  }

  return { leader: tiedForFirst[0], ranks };
}

export type ChannelValueRank = {
  number: number;
  identity: string;
  valueCents: number;
};

export function rankChannelsByValue(
  channels: { number: number; identity: string; valueCents: number }[],
): ChannelValueRank[] {
  return [...channels]
    .filter((c) => c.valueCents > 0)
    .sort((a, b) => {
      if (b.valueCents !== a.valueCents) return b.valueCents - a.valueCents;
      return a.number - b.number;
    });
}
