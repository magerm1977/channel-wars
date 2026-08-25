import { FIRST_CLAIM_CENTS } from "./pricing";

export const CHECKOUT_STALE_MESSAGE =
  "This channel just changed. Refresh and try again.";

export const CHECKOUT_START_FAILED_MESSAGE =
  "Checkout could not be started. Try again shortly.";

export const CONFLICT_REFUND_MESSAGE =
  "Someone else captured this channel first. Your payment is being refunded.";

/** Stripe Checkout Session create; unique per payment_attempt row. */
export function checkoutIdempotencyKey(paymentAttemptId: string): string {
  return `cw_checkout_${paymentAttemptId}`;
}

/** Stripe Refund create; unique per payment_attempt so conflict refunds run once. */
export function conflictRefundIdempotencyKey(paymentAttemptId: string): string {
  return `cw_refund_${paymentAttemptId}`;
}

export type AuthoritativeChannelPrice = {
  frozen: boolean;
  version: number;
  next_capture_price_cents: number;
};

/**
 * Stripe unit_amount comes only from the live channel row.
 * Client-submitted amounts are ignored even if present on the JSON body.
 */
export function stripeAmountFromChannel(channel: AuthoritativeChannelPrice): number {
  const amount = channel.next_capture_price_cents;
  if (!Number.isInteger(amount) || amount < FIRST_CLAIM_CENTS) {
    throw new Error("invalid channel price");
  }
  return amount;
}

export function liveChannelMatchesAttempt(
  live: AuthoritativeChannelPrice,
  expected: { version: number; priceCents: number },
): boolean {
  if (live.frozen) return false;
  if (live.version !== expected.version) return false;
  if (live.next_capture_price_cents !== expected.priceCents) return false;
  return true;
}

export function shouldRefundConflict(result: {
  status: string;
  attempt_status?: string;
}): boolean {
  if (result.status === "conflict") return true;
  return result.status === "already_finalized" && result.attempt_status === "conflict_refund";
}

export function shouldFreezeForDispute(input: {
  currentOwnerId: string | null;
  disputedBroadcasterId: string;
}): boolean {
  return input.currentOwnerId === input.disputedBroadcasterId;
}
