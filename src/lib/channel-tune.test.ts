import { describe, expect, it, vi } from "vitest";
import {
  wrapChannelNumber,
  nextChannelNumber,
  previousChannelNumber,
  channelFromPathname,
  landingChannelNumber,
} from "./channel-tune";
import { validateClaimForm } from "./claim-form";
import { getChannelIdentity } from "./channel-identities";
import { formatUsdFromCents, FIRST_CLAIM_CENTS } from "./pricing";
import { appConfig, resolvePublicAppUrl } from "./config";
import {
  CHECKOUT_UNAVAILABLE_MESSAGE,
  demoPurchasesEnabled,
  demoWebsiteRedirect,
  buildDevNetwork,
  devShowcaseEnabled,
} from "./dev-fixtures";
import { emptyPublicState } from "./empty-state";
import { applyStandings } from "./standings";
import { PRODUCTION_CSP, TV_STATIC_SOUND_SRC } from "./security-headers";
import type { PublicBroadcaster, PublicState } from "./types";

function occupy(
  channel: PublicState["channels"][number],
  owner: PublicBroadcaster,
  valueCents: number,
): PublicState["channels"][number] {
  return {
    ...channel,
    owner,
    original: { id: owner.id, slug: owner.slug, name: owner.name },
    currentValueCents: valueCents,
    nextCapturePriceCents: valueCents + 500,
    captureCount: 1,
    firstClaimedAt: "2026-01-01T00:00:00.000Z",
    lastCapturedAt: "2026-01-01T00:00:00.000Z",
  };
}

describe("channel surfing", () => {
  it("selects CH42", () => {
    expect(wrapChannelNumber(42)).toBe(42);
    expect(getChannelIdentity(42)).toBe("THE ANSWER");
  });

  it("CH+ increments and wraps 69 to 1", () => {
    expect(nextChannelNumber(1)).toBe(2);
    expect(nextChannelNumber(69)).toBe(1);
  });

  it("CH- decrements and wraps 1 to 69", () => {
    expect(previousChannelNumber(2)).toBe(1);
    expect(previousChannelNumber(1)).toBe(69);
  });

  it("deep link /channel/42 is CH42", () => {
    expect(channelFromPathname("/channel/42")).toBe(42);
  });

  it("uses centralized identities", () => {
    expect(getChannelIdentity(1)).toBe("THE ORIGINAL");
    expect(getChannelIdentity(42)).toBe("THE ANSWER");
    expect(getChannelIdentity(67)).toBe("SIX SEVEN");
    expect(getChannelIdentity(68)).toBe("ALMOST NICE");
    expect(getChannelIdentity(69)).toBe("NICE");
  });

  it("unclaimed claim price is $5", () => {
    expect(FIRST_CLAIM_CENTS).toBe(500);
    expect(formatUsdFromCents(FIRST_CLAIM_CENTS)).toBe("$5");
  });
});

describe("landingChannelNumber", () => {
  const brandA: PublicBroadcaster = {
    id: "a",
    slug: "a",
    name: "Alpha",
    tagline: null,
    hasWebsite: true,
    hasX: false,
    xHandle: null,
    logoUrl: null,
    websiteHost: "alpha.test",
  };
  const brandB: PublicBroadcaster = {
    id: "b",
    slug: "b",
    name: "Beta",
    tagline: null,
    hasWebsite: true,
    hasX: false,
    xHandle: null,
    logoUrl: null,
    websiteHost: "beta.test",
  };

  it("returns CH1 when every frequency is dark", () => {
    expect(landingChannelNumber(emptyPublicState())).toBe(1);
  });

  it("returns the only occupied channel", () => {
    const state = applyStandings({
      ...emptyPublicState(),
      channels: emptyPublicState().channels.map((channel) =>
        channel.number === 47 ? occupy(channel, brandA, 500) : channel,
      ),
    });
    expect(landingChannelNumber(state)).toBe(47);
  });

  it("prefers the leader's highest-value channel", () => {
    const state = applyStandings({
      ...emptyPublicState(),
      channels: emptyPublicState().channels.map((channel) => {
        if (channel.number === 10) return occupy(channel, brandA, 500);
        if (channel.number === 20) return occupy(channel, brandA, 2500);
        if (channel.number === 30) return occupy(channel, brandB, 9000);
        return channel;
      }),
    });
    // brandA has 2 channels → leader; CH20 is higher value than CH10
    expect(state.leader?.broadcaster.id).toBe("a");
    expect(landingChannelNumber(state)).toBe(20);
  });

  it("breaks leader ties with the lower channel number", () => {
    const state = applyStandings({
      ...emptyPublicState(),
      channels: emptyPublicState().channels.map((channel) => {
        if (channel.number === 5) return occupy(channel, brandA, 1500);
        if (channel.number === 15) return occupy(channel, brandA, 1500);
        return channel;
      }),
    });
    expect(landingChannelNumber(state)).toBe(5);
  });

  it("lets an explicit query or path channel win over the landing pick", () => {
    const state = buildDevNetwork(emptyPublicState());
    expect(landingChannelNumber(state)).not.toBe(3);
    expect(channelFromPathname("/", "?ch=3")).toBe(3);
    expect(channelFromPathname("/channel/3")).toBe(3);
  });
});

describe("claim form", () => {
  const base = {
    name: "ACME",
    tagline: "AI tools for builders.",
    websiteUrl: "https://acme.example",
    xHandle: "@acme",
    email: "ops@acme.example",
    termsAccepted: true,
    emailRequired: false,
  };

  it("accepts website or X", () => {
    expect(validateClaimForm(base).ok).toBe(true);
    expect(validateClaimForm({ ...base, websiteUrl: "", xHandle: "@acme" }).ok).toBe(true);
    expect(validateClaimForm({ ...base, websiteUrl: "https://acme.example", xHandle: "" }).ok).toBe(true);
  });

  it("rejects invalid website", () => {
    const result = validateClaimForm({ ...base, websiteUrl: "javascript:alert(1)" });
    expect(result.ok).toBe(false);
  });

  it("requires website or X", () => {
    const result = validateClaimForm({ ...base, websiteUrl: "", xHandle: "" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.field).toBe("destination");
  });

  it("requires terms acknowledgement", () => {
    const result = validateClaimForm({ ...base, termsAccepted: false });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.field).toBe("termsAccepted");
  });

  it("does not require email when checkout is disabled", () => {
    const result = validateClaimForm({ ...base, email: "", emailRequired: false });
    expect(result.ok).toBe(true);
  });

  it("requires email when checkout is enabled", () => {
    const result = validateClaimForm({ ...base, email: "", emailRequired: true });
    expect(result.ok).toBe(false);
  });
});

describe("development checkout guards", () => {
  it("names the Stripe-unavailable state", () => {
    expect(CHECKOUT_UNAVAILABLE_MESSAGE).toBe("CHECKOUT UNAVAILABLE — STRIPE NOT CONFIGURED");
  });

  it("cannot enable demo purchases in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEMO_PURCHASES", "true");
    expect(demoPurchasesEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });

  it("only allows safe demo website hosts", () => {
    expect(demoWebsiteRedirect("acme.example")).toBe("https://acme.example");
    expect(demoWebsiteRedirect("javascript:alert(1)")).toBeNull();
  });

  it("keeps CH42 ads and CoachFrame TV branding separate", () => {
    const state = buildDevNetwork(emptyPublicState());
    const ch42 = state.channels.find((channel) => channel.number === 42);
    expect(ch42?.owner?.name).toBe("SPARROWLAUNCH");
    expect(state.leader?.broadcaster.name).toBe("COACHFRAME");
    expect(state.leader?.channelsControlled).toBe(4);
    expect(state.channels.find((channel) => channel.number === 1)?.owner).toBeNull();
  });

  it("allows Next.js inline hydration scripts in production CSP", () => {
    expect(PRODUCTION_CSP).toContain("script-src 'self' 'unsafe-inline'");
    expect(PRODUCTION_CSP).toContain("https://va.vercel-scripts.com");
    expect(PRODUCTION_CSP).toContain("https://vitals.vercel-insights.com");
    expect(PRODUCTION_CSP).toContain("media-src 'self'");
    expect(TV_STATIC_SOUND_SRC).toBe("/sounds/tv-static.mp3");
  });

  it("never enables the advertiser showcase in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("ENABLE_DEV_SHOWCASE", "true");
    vi.stubEnv("DEMO_MODE", "true");
    expect(devShowcaseEnabled()).toBe(false);
    vi.unstubAllEnvs();
  });
});

describe("public app URL", () => {
  it("ignores a blank APP_URL during production builds", () => {
    vi.stubEnv("APP_URL", "");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("VERCEL_URL", "");
    vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => new URL(resolvePublicAppUrl()).toString()).not.toThrow();
    expect(resolvePublicAppUrl()).toBe("https://channelwars.lol");
    vi.unstubAllEnvs();
  });

  it("treats a blank APP_MODE as normal", () => {
    vi.stubEnv("APP_MODE", "");
    expect(appConfig().envMode).toBe("normal");
    vi.unstubAllEnvs();
  });
});
