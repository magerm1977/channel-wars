import { describe, expect, it } from "vitest";
import { applyCapture, createEmptyChannel, type CaptureEngineState, type PaymentAttemptRecord } from "../lib/capture-engine";
import { nextCapturePriceCents, PRICE_LADDER_CENTS, FIRST_CLAIM_CENTS } from "../lib/pricing";
import { determineNetworkLeader } from "../lib/ranking";
import { sanitizeWebsiteUrl, normalizeXHandle } from "../lib/urls";

function engine(channelCount = 1): CaptureEngineState {
  const channels = new Map();
  for (let i = 1; i <= channelCount; i += 1) {
    channels.set(i, createEmptyChannel(i));
  }
  return {
    channels,
    attempts: new Map(),
    processedStripeEvents: new Set(),
    events: [],
  };
}

function attempt(
  partial: Partial<PaymentAttemptRecord> & Pick<PaymentAttemptRecord, "id" | "broadcasterId" | "stripeEventId">,
): PaymentAttemptRecord {
  return {
    channelNumber: 42,
    expectedVersion: 0,
    expectedPriceCents: FIRST_CLAIM_CENTS,
    status: "pending",
    ...partial,
  };
}

function seed(state: CaptureEngineState, att: PaymentAttemptRecord) {
  state.attempts.set(att.id, { ...att, status: "pending" });
}

describe("pricing", () => {
  it("first claim is $5", () => {
    expect(nextCapturePriceCents(0)).toBe(500);
    expect(FIRST_CLAIM_CENTS).toBe(500);
  });

  it("follows the predefined ladder", () => {
    PRICE_LADDER_CENTS.forEach((cents, index) => {
      expect(nextCapturePriceCents(index)).toBe(cents);
    });
  });

  it("grows ~20% and rounds to $5 after the ladder", () => {
    const lastLadder = PRICE_LADDER_CENTS[PRICE_LADDER_CENTS.length - 1];
    expect(nextCapturePriceCents(PRICE_LADDER_CENTS.length - 1)).toBe(lastLadder);
    expect(nextCapturePriceCents(PRICE_LADDER_CENTS.length)).toBe(60500);
    expect(nextCapturePriceCents(PRICE_LADDER_CENTS.length + 1)).toBe(72500);
  });
});

describe("ranking", () => {
  it("most channels wins", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
      { ownerId: "b", valueCents: 50000, lastCapturedAt: "2026-01-03T00:00:00Z" },
    ]);
    expect(leader?.broadcasterId).toBe("a");
    expect(leader?.channelsControlled).toBe(2);
  });

  it("total value breaks channel-count ties", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
      { ownerId: "b", valueCents: 5000, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "b", valueCents: 5000, lastCapturedAt: "2026-01-02T00:00:00Z" },
    ]);
    expect(leader?.broadcasterId).toBe("b");
  });

  it("requires at least 2 channels for the TV", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "a", valueCents: 999999, lastCapturedAt: "2026-01-01T00:00:00Z" },
    ]);
    expect(leader).toBeNull();
  });

  it("incumbent retains a true tie", () => {
    const channels = [
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
      { ownerId: "a", valueCents: 500, lastCapturedAt: "2026-01-03T00:00:00Z" },
      { ownerId: "b", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "b", valueCents: 500, lastCapturedAt: "2026-01-01T01:00:00Z" },
    ];
    const first = determineNetworkLeader(channels, null);
    expect(first.leader?.broadcasterId).toBe("b");
    const retained = determineNetworkLeader(channels, "b");
    expect(retained.leader?.broadcasterId).toBe("b");
  });

  it("does not let one expensive channel beat a two-channel network", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "whale", valueCents: 9_999_900, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "network", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "network", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
    ]);
    expect(leader?.broadcasterId).toBe("network");
    expect(leader?.channelsControlled).toBe(2);
  });

  it("uses earliest standing then id when there is no incumbent", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "zeta", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
      { ownerId: "zeta", valueCents: 500, lastCapturedAt: "2026-01-03T00:00:00Z" },
      { ownerId: "alpha", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "alpha", valueCents: 500, lastCapturedAt: "2026-01-04T00:00:00Z" },
    ]);
    expect(leader?.broadcasterId).toBe("zeta");
  });
});

describe("atomic capture", () => {
  it("lets only the first buyer win a concurrent capture", () => {
    const state = engine();
    const ch = state.channels.get(1)!;
    ch.number = 42;
    state.channels.set(42, ch);
    state.channels.delete(1);

    const a = attempt({
      id: "att-a",
      channelNumber: 42,
      broadcasterId: "buyer-a",
      stripeEventId: "evt-a",
    });
    const b = attempt({
      id: "att-b",
      channelNumber: 42,
      broadcasterId: "buyer-b",
      stripeEventId: "evt-b",
    });

    seed(state, a);
    seed(state, b);
    const first = applyCapture(state, a);
    const second = applyCapture(state, b);

    expect(first.status).toBe("captured");
    expect(second.status).toBe("conflict");
    expect(state.channels.get(42)?.ownerId).toBe("buyer-a");
    expect(state.channels.get(42)?.version).toBe(1);
    expect(state.channels.get(42)?.heldSince).toBeTruthy();
  });

  it("updates only the captured channel's owner", () => {
    const state = engine(3);
    const c1 = attempt({
      id: "c1",
      channelNumber: 1,
      broadcasterId: "coach",
      stripeEventId: "e1",
      expectedVersion: 0,
    });
    const c2 = attempt({
      id: "c2",
      channelNumber: 2,
      broadcasterId: "coach",
      stripeEventId: "e2",
      expectedVersion: 0,
    });
    const c3 = attempt({
      id: "c3",
      channelNumber: 3,
      broadcasterId: "sparrow",
      stripeEventId: "e3",
      expectedVersion: 0,
    });
    seed(state, c1);
    seed(state, c2);
    seed(state, c3);
    applyCapture(state, c1);
    applyCapture(state, c2);
    applyCapture(state, c3);
    expect(state.channels.get(1)?.ownerId).toBe("coach");
    expect(state.channels.get(1)?.originalOwnerId).toBe("coach");
    expect(state.channels.get(2)?.ownerId).toBe("coach");
    expect(state.channels.get(3)?.ownerId).toBe("sparrow");
  });

  it("does not overwrite on a stale expected version", () => {
    const state = engine();
    state.channels.set(42, createEmptyChannel(42));
    const firstAttempt = attempt({
      id: "1",
      channelNumber: 42,
      broadcasterId: "a",
      stripeEventId: "e1",
    });
    const staleAttempt = attempt({
      id: "2",
      channelNumber: 42,
      broadcasterId: "b",
      stripeEventId: "e2",
      expectedVersion: 0,
      expectedPriceCents: 500,
    });
    seed(state, firstAttempt);
    seed(state, staleAttempt);
    applyCapture(state, firstAttempt);
    const stale = applyCapture(state, staleAttempt);
    expect(stale.status).toBe("conflict");
    expect(state.channels.get(42)?.ownerId).toBe("a");
  });

  it("duplicate Stripe events do not duplicate ownership events", () => {
    const state = engine();
    state.channels.set(42, createEmptyChannel(42));
    const payload = attempt({
      id: "1",
      channelNumber: 42,
      broadcasterId: "a",
      stripeEventId: "same-event",
    });
    seed(state, payload);
    const first = applyCapture(state, payload);
    const dup = applyCapture(state, payload);
    expect(first.status).toBe("captured");
    expect(dup.status).toBe("duplicate_event");
    if (dup.status === "duplicate_event") {
      expect(dup.attemptStatus).toBe("captured");
    }
    expect(state.events.filter((e) => e.type === "original_claim")).toHaveLength(1);
  });

  it("does not consume a Stripe event when the attempt is missing", () => {
    const state = engine();
    state.channels.set(42, createEmptyChannel(42));
    const payload = attempt({
      id: "late-row",
      channelNumber: 42,
      broadcasterId: "a",
      stripeEventId: "evt-late",
    });
    const missing = applyCapture(state, payload);
    expect(missing.status).toBe("missing_attempt");
    expect(state.processedStripeEvents.has("evt-late")).toBe(false);

    seed(state, payload);
    const captured = applyCapture(state, payload);
    expect(captured.status).toBe("captured");
    expect(state.channels.get(42)?.ownerId).toBe("a");

    const replay = applyCapture(state, payload);
    expect(replay.status).toBe("duplicate_event");
    expect(state.events.filter((e) => e.type === "original_claim")).toHaveLength(1);
  });
});

describe("Original Broadcaster", () => {
  it("is set only once and never changes after capture", () => {
    const state = engine();
    state.channels.set(42, createEmptyChannel(42));
    const original = attempt({
      id: "1",
      channelNumber: 42,
      broadcasterId: "original",
      stripeEventId: "e1",
    });
    seed(state, original);
    applyCapture(state, original);
    const afterFirst = state.channels.get(42)!;
    const attacker = attempt({
      id: "2",
      channelNumber: 42,
      broadcasterId: "attacker",
      stripeEventId: "e2",
      expectedVersion: afterFirst.version,
      expectedPriceCents: afterFirst.nextCapturePriceCents,
    });
    seed(state, attacker);
    applyCapture(state, attacker);
    const channel = state.channels.get(42)!;
    expect(channel.originalOwnerId).toBe("original");
    expect(channel.ownerId).toBe("attacker");
    expect(channel.heldSince).toBeTruthy();
  });

  it("sets held_since only when occupancy is acquired", () => {
    const state = engine();
    state.channels.set(42, createEmptyChannel(42));
    expect(state.channels.get(42)?.heldSince).toBeNull();
    const original = attempt({
      id: "1",
      channelNumber: 42,
      broadcasterId: "original",
      stripeEventId: "e1",
    });
    seed(state, original);
    applyCapture(state, original);
    const afterClaim = state.channels.get(42)!.heldSince;
    expect(afterClaim).toBeTruthy();
    const attacker = attempt({
      id: "2",
      channelNumber: 42,
      broadcasterId: "attacker",
      stripeEventId: "e2",
      expectedVersion: 1,
      expectedPriceCents: 1000,
    });
    seed(state, attacker);
    applyCapture(state, attacker);
    expect(state.channels.get(42)?.ownerId).toBe("attacker");
    expect(state.channels.get(42)?.heldSince).toBeTruthy();
  });
});

describe("url security", () => {
  it("rejects dangerous schemes", () => {
    expect(sanitizeWebsiteUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeWebsiteUrl("data:text/html,hi")).toBeNull();
    expect(sanitizeWebsiteUrl("file:///etc/passwd")).toBeNull();
  });

  it("accepts https websites", () => {
    expect(sanitizeWebsiteUrl("sparrowlaunch.com")).toBe("https://sparrowlaunch.com/");
    expect(sanitizeWebsiteUrl("https://example.com/path")).toBe("https://example.com/path");
    expect(sanitizeWebsiteUrl("https://bit.ly/x")).toBeNull();
  });

  it("normalizes X handles", () => {
    expect(normalizeXHandle("@SparrowLaunch")).toBe("SparrowLaunch");
    expect(normalizeXHandle("https://x.com/SparrowLaunch")).toBe("SparrowLaunch");
    expect(normalizeXHandle("bad handle!")).toBeNull();
  });
});
