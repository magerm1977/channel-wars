import { describe, expect, it } from "vitest";
import {
  PRICE_DECAY_INTERVAL_MS,
  decayedCapturePriceCents,
} from "./price-decay";
import { FIRST_CLAIM_CENTS, nextCapturePriceCents } from "./pricing";
import { formatPromoTickerLabel, formatPromoTickerLabelCompact, livePromoItems, promoMarqueeTiles, tilePromoItems } from "./promo-items";
import type { PublicChannel } from "./types";

describe("price decay", () => {
  const base = {
    captureCount: 5,
    nextCapturePriceCents: nextCapturePriceCents(5),
    lastCapturedAt: "2026-01-01T00:00:00.000Z",
  };

  it("does nothing before 30 days", () => {
    const result = decayedCapturePriceCents({
      ...base,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS - 1,
    });
    expect(result.changed).toBe(false);
    expect(result.nextCapturePriceCents).toBe(nextCapturePriceCents(5));
  });

  it("steps down one ladder rung after 30 days", () => {
    const result = decayedCapturePriceCents({
      ...base,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS,
    });
    expect(result.changed).toBe(true);
    expect(result.stepsApplied).toBe(1);
    expect(result.nextCapturePriceCents).toBe(nextCapturePriceCents(4));
  });

  it("steps down multiple rungs after multiple intervals", () => {
    const result = decayedCapturePriceCents({
      ...base,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS * 3,
    });
    expect(result.nextCapturePriceCents).toBe(nextCapturePriceCents(2));
    expect(result.stepsApplied).toBe(3);
  });

  it("never decays below the $5 floor", () => {
    const result = decayedCapturePriceCents({
      captureCount: 2,
      nextCapturePriceCents: nextCapturePriceCents(2),
      lastCapturedAt: "2025-01-01T00:00:00.000Z",
      nowMs: Date.parse("2026-08-01T00:00:00.000Z"),
    });
    expect(result.nextCapturePriceCents).toBe(FIRST_CLAIM_CENTS);
  });

  it("is idempotent when already at the target decayed price", () => {
    const once = decayedCapturePriceCents({
      ...base,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS * 2,
    });
    const again = decayedCapturePriceCents({
      captureCount: 5,
      nextCapturePriceCents: once.nextCapturePriceCents,
      lastCapturedAt: base.lastCapturedAt,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS * 2,
    });
    expect(again.changed).toBe(false);
    expect(again.nextCapturePriceCents).toBe(once.nextCapturePriceCents);
  });

  it("skips frozen channels", () => {
    const result = decayedCapturePriceCents({
      ...base,
      frozen: true,
      nowMs: Date.parse("2026-01-01T00:00:00.000Z") + PRICE_DECAY_INTERVAL_MS * 5,
    });
    expect(result.changed).toBe(false);
  });
});

describe("promo items", () => {
  const channel = {
    number: 47,
    identity: "THE AGENT",
    owner: {
      id: "b1",
      slug: "coachframe",
      name: "CoachFrame",
      tagline: "Practice plans",
      hasWebsite: true,
      hasX: false,
      xHandle: null,
      logoUrl: null,
      websiteHost: "www.coachframe.io",
    },
    original: null,
    currentValueCents: 500,
    nextCapturePriceCents: 1000,
    captureCount: 1,
    visitsSent: 3,
    firstClaimedAt: "2026-08-01T00:00:00.000Z",
    lastCapturedAt: "2026-08-01T00:00:00.000Z",
    frozen: false,
  } satisfies PublicChannel;

  it("builds crawl labels and outbound /go links for claimed channels", () => {
    const items = livePromoItems([channel]);
    expect(items).toHaveLength(1);
    expect(items[0].href).toBe("/go/47");
    expect(formatPromoTickerLabel(items[0])).toBe("CH47: THE AGENT — coachframe.io");
    expect(formatPromoTickerLabelCompact(items[0])).toBe("CH47 · coachframe.io");
  });

  it("routes X-only owners through /x and falls back to /channel", () => {
    const xOnly = {
      ...channel,
      owner: {
        ...channel.owner!,
        hasWebsite: false,
        websiteHost: null,
        hasX: true,
        xHandle: "CoachFrame",
      },
    };
    expect(livePromoItems([xOnly])[0].href).toBe("/x/47");
    const neither = {
      ...channel,
      owner: {
        ...channel.owner!,
        hasWebsite: false,
        websiteHost: null,
        hasX: false,
        xHandle: null,
      },
    };
    expect(livePromoItems([neither])[0].href).toBe("/channel/47");
  });

  it("omits empty and frozen channels", () => {
    expect(livePromoItems([{ ...channel, owner: null }])).toHaveLength(0);
    expect(livePromoItems([{ ...channel, frozen: true }])).toHaveLength(0);
  });

  it("tiles a single entry enough times to fill a marquee half", () => {
    expect(promoMarqueeTiles(1)).toBe(6);
    expect(promoMarqueeTiles(3)).toBe(2);
    expect(promoMarqueeTiles(6)).toBe(1);
    expect(tilePromoItems(["a"], 3)).toEqual(["a", "a", "a"]);
    expect(tilePromoItems(["a", "b"], 2)).toEqual(["a", "b", "a", "b"]);
  });
});
