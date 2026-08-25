import { describe, expect, it } from "vitest";
import { checkoutPayloadSchema } from "./validation";
import { TERMS_VERSION } from "./terms";
import {
  checkoutIdempotencyKey,
  conflictRefundIdempotencyKey,
  liveChannelMatchesAttempt,
  shouldFreezeForDispute,
  shouldRefundConflict,
  stripeAmountFromChannel,
} from "./checkout-authority";
import { sanitizeWebsiteUrl, normalizeXHandle } from "./urls";

const basePayload = {
  channelNumber: 1,
  name: "CoachFrame",
  tagline: "Practice",
  websiteUrl: "https://coachframe.io",
  xHandle: "",
  email: "ops@coachframe.io",
  termsAccepted: true as const,
  termsVersion: TERMS_VERSION,
};

describe("server-authoritative checkout amount", () => {
  it("ignores a client-submitted price field", () => {
    const parsed = checkoutPayloadSchema.safeParse({
      ...basePayload,
      price: 100,
      amount: 100,
      nextCapturePriceCents: 100,
      unit_amount: 100,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).not.toHaveProperty("price");
      expect(parsed.data).not.toHaveProperty("amount");
      expect(parsed.data).not.toHaveProperty("nextCapturePriceCents");
    }
    expect(
      stripeAmountFromChannel({
        frozen: false,
        version: 2,
        next_capture_price_cents: 1500,
      }),
    ).toBe(1500);
  });

  it("rejects a stale live channel before Stripe session create", () => {
    expect(
      liveChannelMatchesAttempt(
        { frozen: false, version: 1, next_capture_price_cents: 1000 },
        { version: 0, priceCents: 500 },
      ),
    ).toBe(false);
    expect(
      liveChannelMatchesAttempt(
        { frozen: false, version: 0, next_capture_price_cents: 500 },
        { version: 0, priceCents: 500 },
      ),
    ).toBe(true);
  });

  it("uses distinct Stripe idempotency keys per payment attempt", () => {
    const a = "11111111-1111-1111-1111-111111111111";
    const b = "22222222-2222-2222-2222-222222222222";
    expect(checkoutIdempotencyKey(a)).not.toBe(checkoutIdempotencyKey(b));
    expect(conflictRefundIdempotencyKey(a)).not.toBe(conflictRefundIdempotencyKey(b));
    expect(checkoutIdempotencyKey(a)).not.toBe(conflictRefundIdempotencyKey(a));
  });

  it("refunds conflict and already-finalized conflict_refund exactly as a conflict", () => {
    expect(shouldRefundConflict({ status: "conflict" })).toBe(true);
    expect(
      shouldRefundConflict({ status: "already_finalized", attempt_status: "conflict_refund" }),
    ).toBe(true);
    expect(
      shouldRefundConflict({ status: "duplicate_event", attempt_status: "conflict_refund" }),
    ).toBe(true);
    expect(shouldRefundConflict({ status: "captured" })).toBe(false);
    expect(shouldRefundConflict({ status: "duplicate_event" })).toBe(false);
    expect(
      shouldRefundConflict({
        status: "duplicate_event",
        attempt_status: "conflict_refund",
        stripe_refund_id: "re_already",
      }),
    ).toBe(false);
  });

  it("does not freeze a later legitimate owner after a dispute", () => {
    expect(
      shouldFreezeForDispute({
        currentOwnerId: "winner",
        disputedBroadcasterId: "loser",
      }),
    ).toBe(false);
    expect(
      shouldFreezeForDispute({
        currentOwnerId: "disputer",
        disputedBroadcasterId: "disputer",
      }),
    ).toBe(true);
  });
});

describe("advertiser destination policy", () => {
  it("rejects URL shorteners on the server", () => {
    expect(sanitizeWebsiteUrl("https://bit.ly/abc")).toBeNull();
    expect(sanitizeWebsiteUrl("https://tinyurl.com/abc")).toBeNull();
    expect(sanitizeWebsiteUrl("https://t.co/abc")).toBeNull();
    expect(sanitizeWebsiteUrl("https://coachframe.io")).toBe("https://coachframe.io/");
  });

  it("rejects script-like X handles", () => {
    expect(normalizeXHandle("javascript:alert(1)")).toBeNull();
    expect(normalizeXHandle("https://evil.test/x")).toBeNull();
    expect(normalizeXHandle("@ok_handle")).toBe("ok_handle");
  });
});
