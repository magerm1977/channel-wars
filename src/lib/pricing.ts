/** Authoritative capture price ladder. Never compute this in the browser for payment. */

export const FIRST_CLAIM_CENTS = 500;

const LADDER_DOLLARS = [
  5, 10, 15, 20, 25, 30, 40, 50, 60, 75, 90, 110, 135, 165, 200, 240, 290, 350,
  420, 505,
] as const;

export const PRICE_LADDER_CENTS = LADDER_DOLLARS.map((dollars) => dollars * 100);

const POST_LADDER_GROWTH = 1.2;
const ROUND_TO_CENTS = 500;

export function roundToNearestFiveDollars(cents: number): number {
  return Math.max(ROUND_TO_CENTS, Math.round(cents / ROUND_TO_CENTS) * ROUND_TO_CENTS);
}

/**
 * Price to claim/capture a channel given how many successful purchases it already has.
 * captureCount 0 → $5 first claim. After each success, captureCount increments.
 */
export function nextCapturePriceCents(captureCount: number): number {
  if (!Number.isInteger(captureCount) || captureCount < 0) {
    throw new Error("captureCount must be a non-negative integer");
  }

  if (captureCount < PRICE_LADDER_CENTS.length) {
    return PRICE_LADDER_CENTS[captureCount];
  }

  let price = PRICE_LADDER_CENTS[PRICE_LADDER_CENTS.length - 1];
  const extraCaptures = captureCount - (PRICE_LADDER_CENTS.length - 1);
  for (let i = 0; i < extraCaptures; i += 1) {
    price = roundToNearestFiveDollars(price * POST_LADDER_GROWTH);
  }
  return price;
}

export function priceAfterSuccessfulCapture(captureCountBefore: number): {
  paidCents: number;
  nextCents: number;
  captureCountAfter: number;
} {
  const paidCents = nextCapturePriceCents(captureCountBefore);
  const captureCountAfter = captureCountBefore + 1;
  return {
    paidCents,
    nextCents: nextCapturePriceCents(captureCountAfter),
    captureCountAfter,
  };
}

export function formatUsdFromCents(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

