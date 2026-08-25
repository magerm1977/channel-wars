import {
  CHANNEL_COUNT,
  CHANNEL_IDENTITIES,
  allChannelNumbers,
} from "./channel-identities";
import { nextCapturePriceCents } from "./pricing";
import type { PublicState } from "./types";

export function emptyPublicState(): PublicState {
  return {
    generatedAt: new Date().toISOString(),
    availability: "live",
    mode: "normal",
    channels: allChannelNumbers().map((number) => ({
      number,
      identity: CHANNEL_IDENTITIES[number],
      owner: null,
      original: null,
      currentValueCents: 0,
      nextCapturePriceCents: nextCapturePriceCents(0),
      captureCount: 0,
      visitsSent: 0,
      firstClaimedAt: null,
      lastCapturedAt: null,
      frozen: false,
    })),
    originalClaimed: 0,
    originalRemaining: CHANNEL_COUNT,
    originalsComplete: false,
    leader: null,
    broadcasterRanks: [],
    channelRanks: [],
    flags: {
      purchasesPaused: false,
      claimsPaused: false,
      capturesPaused: false,
      readOnly: false,
    },
    recentEvents: [],
    payments: {
      stripeConfigured: false,
      demoPurchases: false,
    },
  };
}
