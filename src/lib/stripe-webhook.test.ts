import { beforeEach, describe, expect, it, vi } from "vitest";
import { conflictRefundIdempotencyKey } from "./checkout-authority";
import {
  parsePaymentAttemptId,
  parseSessionChannelNumber,
  sessionChannelMatchesAttempt,
  stripeLivemodeMismatchesKey,
} from "./stripe-webhook-policy";

const ATTEMPT_ID = "11111111-1111-4111-8111-111111111111";
const PI_ID = "pi_test_1";
const EVENT_ID = "evt_test_1";

const config = vi.hoisted(() => ({
  stripeWebhookSecret: "whsec_test",
  stripeSecretKey: "sk_live_dummy",
}));

const constructEvent = vi.hoisted(() => vi.fn());
const refundsCreate = vi.hoisted(() => vi.fn());
const finalizePaidAttempt = vi.hoisted(() => vi.fn());
const recordConflictRefundId = vi.hoisted(() => vi.fn());
const recordStripeDispute = vi.hoisted(() => vi.fn());

vi.mock("./config", () => ({
  appConfig: () => config,
}));

vi.mock("./stripe", () => ({
  getStripe: () => ({
    webhooks: { constructEvent },
    refunds: { create: refundsCreate },
  }),
}));

vi.mock("./finalize-capture", () => ({
  finalizePaidAttempt,
  recordConflictRefundId,
}));

vi.mock("./stripe-dispute", () => ({
  recordStripeDispute,
}));

import { handleStripeWebhook } from "./stripe-webhook";

function paidSessionEvent(overrides?: {
  livemode?: boolean;
  payment_status?: string;
  payment_attempt_id?: string;
  channel_number?: string;
  eventId?: string;
}) {
  return {
    id: overrides?.eventId ?? EVENT_ID,
    type: "checkout.session.completed",
    livemode: overrides?.livemode ?? true,
    data: {
      object: {
        payment_status: overrides?.payment_status ?? "paid",
        payment_intent: PI_ID,
        metadata: {
          payment_attempt_id: overrides?.payment_attempt_id ?? ATTEMPT_ID,
          channel_number: overrides?.channel_number ?? "7",
        },
      },
    },
  };
}

function webhookRequest(body = '{"id":"evt"}') {
  return new Request("https://www.channelwars.lol/api/webhooks/stripe", {
    method: "POST",
    headers: { "stripe-signature": "t=1,v1=sig" },
    body,
  });
}

describe("stripe webhook policy", () => {
  it("accepts UUIDs and rejects arbitrary attempt ids", () => {
    expect(parsePaymentAttemptId(ATTEMPT_ID)).toBe(ATTEMPT_ID);
    expect(parsePaymentAttemptId("not-a-uuid")).toBeNull();
    expect(parsePaymentAttemptId("'; drop table payment_attempts;--")).toBeNull();
    expect(parsePaymentAttemptId("")).toBeNull();
  });

  it("does not retarget capture from channel_number metadata", () => {
    expect(parseSessionChannelNumber("7")).toBe(7);
    expect(parseSessionChannelNumber("07")).toBeNull();
    expect(sessionChannelMatchesAttempt(7, 7)).toBe(true);
    expect(sessionChannelMatchesAttempt(8, 7)).toBe(false);
    expect(sessionChannelMatchesAttempt(null, 7)).toBe(false);
  });

  it("rejects live/test mode mismatches without using the secret value", () => {
    expect(stripeLivemodeMismatchesKey(false, "sk_live_dummy")).toBe(true);
    expect(stripeLivemodeMismatchesKey(true, "sk_test_dummy")).toBe(true);
    expect(stripeLivemodeMismatchesKey(true, "sk_live_dummy")).toBe(false);
    expect(stripeLivemodeMismatchesKey(false, "sk_test_dummy")).toBe(false);
  });
});

describe("handleStripeWebhook", () => {
  beforeEach(() => {
    constructEvent.mockReset();
    refundsCreate.mockReset();
    finalizePaidAttempt.mockReset();
    recordConflictRefundId.mockReset();
    recordStripeDispute.mockReset();
    config.stripeWebhookSecret = "whsec_test";
    config.stripeSecretKey = "sk_live_dummy";
    recordConflictRefundId.mockResolvedValue(undefined);
    recordStripeDispute.mockResolvedValue({ received: true });
  });

  it("rejects a forged webhook without invoking capture", async () => {
    constructEvent.mockImplementation(() => {
      throw new Error("bad sig");
    });
    const response = await handleStripeWebhook(webhookRequest("forged"));
    expect(response.status).toBe(400);
    expect(finalizePaidAttempt).not.toHaveBeenCalled();
    expect(constructEvent).toHaveBeenCalledWith("forged", "t=1,v1=sig", "whsec_test");
  });

  it("rejects a missing signature", async () => {
    const response = await handleStripeWebhook(
      new Request("https://www.channelwars.lol/api/webhooks/stripe", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(response.status).toBe(400);
    expect(constructEvent).not.toHaveBeenCalled();
    expect(finalizePaidAttempt).not.toHaveBeenCalled();
  });

  it("rejects a malformed payment_attempt_id", async () => {
    constructEvent.mockReturnValue(paidSessionEvent({ payment_attempt_id: "not-a-uuid" }));
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(400);
    expect(finalizePaidAttempt).not.toHaveBeenCalled();
  });

  it("rejects a channel metadata mismatch", async () => {
    constructEvent.mockReturnValue(paidSessionEvent({ channel_number: "8" }));
    finalizePaidAttempt.mockResolvedValue({ status: "channel_mismatch" });
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(400);
    expect(finalizePaidAttempt).toHaveBeenCalledWith(
      expect.objectContaining({
        attemptId: ATTEMPT_ID,
        sessionChannelNumber: 8,
      }),
    );
    expect(refundsCreate).not.toHaveBeenCalled();
  });

  it("rejects a test-mode event against a live secret key", async () => {
    constructEvent.mockReturnValue(paidSessionEvent({ livemode: false }));
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(400);
    expect(finalizePaidAttempt).not.toHaveBeenCalled();
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain("sk_live_");
  });

  it("leaves a successful capture unchanged", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt.mockResolvedValue({
      status: "captured",
      channel_number: 7,
      event_type: "original_claim",
    });
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      received: true,
      result: {
        status: "captured",
        channel_number: 7,
        event_type: "original_claim",
      },
    });
    expect(refundsCreate).not.toHaveBeenCalled();
  });

  it("does not recapture a duplicate successfully processed event", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt.mockResolvedValue({
      status: "duplicate_event",
      attempt_status: "captured",
    });
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(200);
    expect(refundsCreate).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.result.status).toBe("duplicate_event");
  });

  it("refunds a first conflict and records the Stripe refund id", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt.mockResolvedValue({ status: "conflict", attempt_status: "conflict_refund" });
    refundsCreate.mockResolvedValue({ id: "re_1" });
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(200);
    expect(refundsCreate).toHaveBeenCalledTimes(1);
    expect(refundsCreate).toHaveBeenCalledWith(
      { payment_intent: PI_ID },
      { idempotencyKey: conflictRefundIdempotencyKey(ATTEMPT_ID) },
    );
    expect(recordConflictRefundId).toHaveBeenCalledWith(ATTEMPT_ID, "re_1");
  });

  it("retries a conflict refund after the refund API fails on the same Stripe event", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt
      .mockResolvedValueOnce({ status: "conflict", attempt_status: "conflict_refund" })
      .mockResolvedValueOnce({
        status: "duplicate_event",
        attempt_status: "conflict_refund",
      })
      .mockResolvedValueOnce({
        status: "duplicate_event",
        attempt_status: "conflict_refund",
        stripe_refund_id: "re_1",
      });
    refundsCreate.mockRejectedValueOnce(new Error("stripe down")).mockResolvedValueOnce({ id: "re_1" });

    const failed = await handleStripeWebhook(webhookRequest());
    expect(failed.status).toBe(503);
    expect(recordConflictRefundId).not.toHaveBeenCalled();

    const retried = await handleStripeWebhook(webhookRequest());
    expect(retried.status).toBe(200);
    expect(refundsCreate).toHaveBeenCalledTimes(2);
    expect(refundsCreate.mock.calls[1][1]).toEqual({
      idempotencyKey: conflictRefundIdempotencyKey(ATTEMPT_ID),
    });
    expect(recordConflictRefundId).toHaveBeenCalledWith(ATTEMPT_ID, "re_1");

    const subsequent = await handleStripeWebhook(webhookRequest());
    expect(subsequent.status).toBe(200);
    expect(refundsCreate).toHaveBeenCalledTimes(2);
  });

  it("does not create another Stripe refund when the refund id is already stored", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt.mockResolvedValue({
      status: "duplicate_event",
      attempt_status: "conflict_refund",
      stripe_refund_id: "re_existing",
    });
    const response = await handleStripeWebhook(webhookRequest());
    expect(response.status).toBe(200);
    expect(refundsCreate).not.toHaveBeenCalled();
  });

  it("returns 503 on missing attempt so a later retry can capture", async () => {
    constructEvent.mockReturnValue(paidSessionEvent());
    finalizePaidAttempt
      .mockResolvedValueOnce({ status: "missing_attempt" })
      .mockResolvedValueOnce({ status: "captured", event_type: "original_claim", channel_number: 7 });

    const first = await handleStripeWebhook(webhookRequest());
    expect(first.status).toBe(503);
    expect(refundsCreate).not.toHaveBeenCalled();

    const second = await handleStripeWebhook(webhookRequest());
    expect(second.status).toBe(200);
    const body = await second.json();
    expect(body.result.status).toBe("captured");
  });
});
