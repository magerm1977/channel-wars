import { nextCapturePriceCents } from "./pricing";

export type ChannelRecord = {
  number: number;
  version: number;
  ownerId: string | null;
  originalOwnerId: string | null;
  currentValueCents: number;
  nextCapturePriceCents: number;
  captureCount: number;
  frozen: boolean;
  heldSince: string | null;
};

export type PaymentAttemptRecord = {
  id: string;
  channelNumber: number;
  broadcasterId: string;
  expectedVersion: number;
  expectedPriceCents: number;
  stripeEventId: string;
  status: "pending" | "captured" | "conflict_refund" | "failed";
};

export type ChannelEventRecord = {
  type:
    | "original_claim"
    | "capture"
    | "counterattack"
    | "refund_conflict"
    | "leader_change";
  channelNumber: number;
  broadcasterId: string;
  previousBroadcasterId: string | null;
  amountCents: number;
  channelVersionBefore: number;
  channelVersionAfter: number | null;
  stripeEventId: string;
};

export type CaptureEngineState = {
  channels: Map<number, ChannelRecord>;
  attempts: Map<string, PaymentAttemptRecord>;
  processedStripeEvents: Set<string>;
  events: ChannelEventRecord[];
};

export type CaptureResult =
  | { status: "captured"; channel: ChannelRecord; event: ChannelEventRecord }
  | { status: "conflict"; channel: ChannelRecord; event: ChannelEventRecord }
  | { status: "duplicate_event"; attemptStatus: PaymentAttemptRecord["status"] }
  | { status: "already_finalized"; attemptStatus: PaymentAttemptRecord["status"] }
  | { status: "missing_attempt" };

export function createEmptyChannel(number: number): ChannelRecord {
  return {
    number,
    version: 0,
    ownerId: null,
    originalOwnerId: null,
    currentValueCents: 0,
    nextCapturePriceCents: nextCapturePriceCents(0),
    captureCount: 0,
    frozen: false,
    heldSince: null,
  };
}

/**
 * Pure in-memory model of the production SQL capture function.
 * Used for race, idempotency, and Original Broadcaster tests.
 */
export function applyCapture(
  state: CaptureEngineState,
  attempt: PaymentAttemptRecord,
): CaptureResult {
  const existing = state.attempts.get(attempt.id);
  if (!existing) {
    return { status: "missing_attempt" };
  }

  if (state.processedStripeEvents.has(attempt.stripeEventId)) {
    return { status: "duplicate_event", attemptStatus: existing.status };
  }
  state.processedStripeEvents.add(attempt.stripeEventId);

  if (
    existing.status === "captured" ||
    existing.status === "conflict_refund" ||
    existing.status === "failed"
  ) {
    return { status: "already_finalized", attemptStatus: existing.status };
  }

  const channel = state.channels.get(attempt.channelNumber);
  if (!channel) {
    throw new Error("Unknown channel");
  }

  const stale =
    channel.frozen ||
    channel.version !== attempt.expectedVersion ||
    channel.nextCapturePriceCents !== attempt.expectedPriceCents;

  if (stale) {
    const event: ChannelEventRecord = {
      type: "refund_conflict",
      channelNumber: channel.number,
      broadcasterId: attempt.broadcasterId,
      previousBroadcasterId: channel.ownerId,
      amountCents: attempt.expectedPriceCents,
      channelVersionBefore: channel.version,
      channelVersionAfter: channel.version,
      stripeEventId: attempt.stripeEventId,
    };
    state.events.push(event);
    state.attempts.set(attempt.id, { ...attempt, status: "conflict_refund" });
    return { status: "conflict", channel, event };
  }

  const previousOwnerId = channel.ownerId;
  const isOriginal = channel.originalOwnerId === null;
  const isCounterattack =
    !isOriginal && previousOwnerId !== null && previousOwnerId !== attempt.broadcasterId;

  channel.ownerId = attempt.broadcasterId;
  if (channel.originalOwnerId === null) {
    channel.originalOwnerId = attempt.broadcasterId;
  }
  channel.currentValueCents = attempt.expectedPriceCents;
  channel.captureCount += 1;
  channel.nextCapturePriceCents = nextCapturePriceCents(channel.captureCount);
  channel.heldSince = new Date().toISOString();
  const versionBefore = channel.version;
  channel.version += 1;

  const event: ChannelEventRecord = {
    type: isOriginal ? "original_claim" : isCounterattack ? "counterattack" : "capture",
    channelNumber: channel.number,
    broadcasterId: attempt.broadcasterId,
    previousBroadcasterId: previousOwnerId,
    amountCents: attempt.expectedPriceCents,
    channelVersionBefore: versionBefore,
    channelVersionAfter: channel.version,
    stripeEventId: attempt.stripeEventId,
  };
  state.events.push(event);
  state.attempts.set(attempt.id, { ...attempt, status: "captured" });
  return { status: "captured", channel, event };
}
