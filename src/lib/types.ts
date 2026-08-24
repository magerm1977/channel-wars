export type PublicBroadcaster = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  hasWebsite: boolean;
  hasX: boolean;
  xHandle: string | null;
  logoUrl: string | null;
  websiteHost: string | null;
};

export type PublicChannel = {
  number: number;
  identity: string;
  owner: PublicBroadcaster | null;
  original: Pick<PublicBroadcaster, "id" | "slug" | "name"> | null;
  currentValueCents: number;
  nextCapturePriceCents: number;
  captureCount: number;
  firstClaimedAt: string | null;
  lastCapturedAt: string | null;
  frozen: boolean;
};

export type PublicLeader = {
  broadcaster: PublicBroadcaster;
  channelsControlled: number;
  totalValueCents: number;
} | null;

export type PublicRank = {
  rank: number;
  broadcaster: PublicBroadcaster;
  channelsControlled: number;
  totalValueCents: number;
};

export type PublicChannelRank = {
  rank: number;
  number: number;
  identity: string;
  valueCents: number;
};

export type AppFlags = {
  purchasesPaused: boolean;
  claimsPaused: boolean;
  capturesPaused: boolean;
  readOnly: boolean;
};

export type NetworkAvailability = "live" | "degraded" | "unavailable";

export type PublicState = {
  generatedAt: string;
  availability: NetworkAvailability;
  mode: "normal" | "defense" | "lockdown";
  channels: PublicChannel[];
  originalClaimed: number;
  originalRemaining: number;
  originalsComplete: boolean;
  leader: PublicLeader;
  broadcasterRanks: PublicRank[];
  channelRanks: PublicChannelRank[];
  flags: AppFlags;
  recentEvents: PublicEvent[];
  payments: {
    stripeConfigured: boolean;
    demoPurchases: boolean;
  };
  debug?: {
    showcase: boolean;
  };
};

export type PublicEvent = {
  id: string;
  type: string;
  channelNumber: number | null;
  createdAt: string;
  headline: string;
};

export type KillSwitches = AppFlags & {
  frozenChannels: number[];
  blockedDomains: string[];
};
