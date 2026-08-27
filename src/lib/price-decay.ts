/** Inactivity price decay along the capture ladder. Does not change FIRST_CLAIM_CENTS. */

import { FIRST_CLAIM_CENTS, nextCapturePriceCents } from "./pricing";

/** One ladder step down after this much time without a successful capture. */
export const PRICE_DECAY_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

export type PriceDecayInput = {
  captureCount: number;
  nextCapturePriceCents: number;
  lastCapturedAt: string | null;
  frozen?: boolean;
  nowMs?: number;
};

export type PriceDecayResult = {
  nextCapturePriceCents: number;
  stepsApplied: number;
  changed: boolean;
};

/**
 * Idempotent target next-capture price after N full decay intervals since last capture.
 * Steps down the same ladder used for captures; never below the floor ($5 / captureCount 0).
 * Does not invent prices between ladder rungs.
 */
export function decayedCapturePriceCents(input: PriceDecayInput): PriceDecayResult {
  const current = input.nextCapturePriceCents;
  if (input.frozen) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }
  if (!Number.isInteger(input.captureCount) || input.captureCount <= 0) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }
  if (!input.lastCapturedAt) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }
  if (!Number.isInteger(current) || current <= FIRST_CLAIM_CENTS) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }

  const nowMs = input.nowMs ?? Date.now();
  const capturedAt = Date.parse(input.lastCapturedAt);
  if (!Number.isFinite(capturedAt) || capturedAt > nowMs) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }

  const maxSteps = Math.floor((nowMs - capturedAt) / PRICE_DECAY_INTERVAL_MS);
  if (maxSteps <= 0) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }

  const targetCount = Math.max(0, input.captureCount - maxSteps);
  const targetPrice = nextCapturePriceCents(targetCount);
  if (targetPrice >= current) {
    return { nextCapturePriceCents: current, stepsApplied: 0, changed: false };
  }

  const stepsApplied = Math.max(0, input.captureCount - targetCount);
  return {
    nextCapturePriceCents: targetPrice,
    stepsApplied,
    changed: true,
  };
}
