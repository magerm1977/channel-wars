import { FIRST_CLAIM_CENTS } from "./pricing";
import { applyStandings } from "./standings";
import type { PublicBroadcaster, PublicChannel, PublicState } from "./types";

function nonProduction(): boolean {
  return process.env.NODE_ENV !== "production";
}

export function demoPurchasesEnabled(): boolean {
  if (!nonProduction()) return false;
  return ["1", "true", "yes", "on"].includes(
    (process.env.ENABLE_DEMO_PURCHASES ?? "").toLowerCase(),
  );
}

export function devShowcaseEnabled(): boolean {
  if (!nonProduction()) return false;
  const flags = [
    process.env.ENABLE_DEV_SHOWCASE,
    process.env.ENABLE_DEV_SHOWCASE,
    process.env.DEMO_MODE,
  ];
  return flags.some((value) => ["1", "true", "yes", "on"].includes((value ?? "").toLowerCase()));
}

export const CHECKOUT_UNAVAILABLE_MESSAGE =
  "CHECKOUT UNAVAILABLE — STRIPE NOT CONFIGURED";

const SPARROW_LOGO =
  "data:image/svg+xml," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="8" fill="#04140a"/>
      <path d="M8 40c12-18 20-24 28-24 6 0 10 4 12 10 8-2 14 2 16 8-10 2-16 0-22-6-6 10-16 16-34 18z" fill="#5dff7a"/>
      <circle cx="44" cy="20" r="4" fill="#e8a317"/>
    </svg>`,
  );

const SPARROWLAUNCH: PublicBroadcaster = {
  id: "dev-sparrowlaunch",
  slug: "sparrowlaunch",
  name: "SPARROWLAUNCH",
  tagline: "Salesforce · Automation · Apps",
  hasWebsite: true,
  hasX: true,
  xHandle: "SparrowLaunch",
  logoUrl: SPARROW_LOGO,
  websiteHost: "sparrowlaunch.com",
};

const COACHFRAME: PublicBroadcaster = {
  id: "dev-coachframe",
  slug: "coachframe",
  name: "COACHFRAME",
  tagline: "Practice plans for coaches.",
  hasWebsite: true,
  hasX: true,
  xHandle: "CoachFrame",
  logoUrl: null,
  websiteHost: "coachframe.com",
};

const RIVET: PublicBroadcaster = {
  id: "dev-rivet",
  slug: "rivet",
  name: "RIVET",
  tagline: "Ops software for shops.",
  hasWebsite: true,
  hasX: true,
  xHandle: "Rivet",
  logoUrl: null,
  websiteHost: "rivet.example",
};

function occupy(
  channel: PublicChannel,
  owner: PublicBroadcaster,
  valueCents: number,
  nextCents: number,
): PublicChannel {
  return {
    ...channel,
    owner,
    original: { id: owner.id, slug: owner.slug, name: owner.name },
    currentValueCents: valueCents,
    nextCapturePriceCents: nextCents,
    captureCount: 1,
    firstClaimedAt: "2026-01-01T00:00:00.000Z",
    lastCapturedAt: "2026-01-01T00:00:00.000Z",
  };
}

function clearDevOwners(channel: PublicChannel): PublicChannel {
  if (!channel.owner?.id.startsWith("dev-")) return channel;
  return {
    ...channel,
    owner: null,
    original: null,
    currentValueCents: 0,
    nextCapturePriceCents: FIRST_CLAIM_CENTS,
    captureCount: 0,
    visitsSent: 0,
    firstClaimedAt: null,
    lastCapturedAt: null,
  };
}

export type DevShowcaseVariant = "default" | "leader-shift";

export function buildDevNetwork(
  state: PublicState,
  variant: DevShowcaseVariant = "default",
): PublicState {
  const coachChannels = new Set([10, 20, 30, 40]);
  const rivetExtra = new Set([11, 12, 13]);
  const channels = state.channels.map((channel) => {
    const cleared = clearDevOwners(channel);
    if (cleared.number === 42) {
      return occupy(cleared, SPARROWLAUNCH, 2500, 3000);
    }
    if (variant === "default" && coachChannels.has(cleared.number)) {
      return occupy(cleared, COACHFRAME, 1500, 2000);
    }
    if (variant === "leader-shift") {
      if (cleared.number === 10 || cleared.number === 20 || cleared.number === 30) {
        return occupy(cleared, COACHFRAME, 1500, 2000);
      }
      if (cleared.number === 40 || rivetExtra.has(cleared.number)) {
        return occupy(cleared, RIVET, 1800, 2200);
      }
    }
    return cleared;
  });
  return applyStandings(
    {
      ...state,
      channels,
      debug: { showcase: true },
    },
    variant === "leader-shift" ? "dev-coachframe" : null,
  );
}

export function applyDevShowcase(state: PublicState): PublicState {
  if (!devShowcaseEnabled()) return state;
  return buildDevNetwork(state, "default");
}

export function unclaimedClaimPriceCents(): number {
  return FIRST_CLAIM_CENTS;
}

export function demoWebsiteRedirect(host: string | null | undefined): string | null {
  if (!host) return null;
  const normalized = host.toLowerCase().replace(/^www\./, "");
  if (!/^[a-z0-9.-]+$/.test(normalized)) return null;
  return `https://${normalized}`;
}

export function demoXRedirect(handle: string | null | undefined): string | null {
  if (!handle) return null;
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  return `https://x.com/${handle}`;
}
