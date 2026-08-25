import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { appConfig } from "./config";
import {
  conflictRefundIdempotencyKey,
  CONFLICT_REFUND_MESSAGE,
  shouldRefundConflict,
} from "./checkout-authority";
import { getStripe } from "./stripe";
import { recordStripeDispute } from "./stripe-dispute";
import { finalizePaidAttempt, recordConflictRefundId } from "./finalize-capture";
import {
  parsePaymentAttemptId,
  parseSessionChannelNumber,
  stripeLivemodeMismatchesKey,
} from "./stripe-webhook-policy";

export const stripeWebhookRuntime = "nodejs" as const;
export const stripeWebhookDynamic = "force-dynamic" as const;

async function refundConflictOnce(attemptId: string, paymentIntent: string) {
  return getStripe().refunds.create(
    { payment_intent: paymentIntent },
    { idempotencyKey: conflictRefundIdempotencyKey(attemptId) },
  );
}

/**
 * Amount defense-in-depth: we do not compare Checkout `amount_total` to
 * `expected_price_cents`. Automatic Tax can make `amount_total` larger than the
 * server-set line `unit_amount`. Fetching and walking `line_items` on every
 * webhook would add a live Stripe retrieve to the capture path (timeouts,
 * partial expansions, tax/line shape). Capture already uses the
 * server-created Checkout `unit_amount` from the live channel row, stores that
 * on `payment_attempts.expected_price_cents`, and `apply_capture` refuses the
 * row unless version + `next_capture_price_cents` still match that attempt.
 */

export async function handleStripeWebhook(request: Request): Promise<NextResponse> {
  const config = appConfig();
  const secret = config.stripeWebhookSecret;
  if (!secret) {
    return NextResponse.json({ error: "Webhook secret missing." }, { status: 500 });
  }

  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature." }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(body, signature, secret);
  } catch {
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  if (stripeLivemodeMismatchesKey(event.livemode, config.stripeSecretKey)) {
    return NextResponse.json({ error: "Mode mismatch." }, { status: 400 });
  }

  if (event.type === "charge.dispute.created") {
    const result = await recordStripeDispute(event);
    return NextResponse.json(result);
  }

  if (event.type !== "checkout.session.completed") {
    return NextResponse.json({ received: true });
  }

  const session = event.data.object as Stripe.Checkout.Session;
  if (session.payment_status !== "paid") {
    return NextResponse.json({ received: true, skipped: "unpaid" });
  }

  const attemptId = parsePaymentAttemptId(session.metadata?.payment_attempt_id);
  if (!attemptId) {
    return NextResponse.json({ error: "Invalid attempt metadata." }, { status: 400 });
  }

  const paymentIntent =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : session.payment_intent?.id ?? null;

  const result = await finalizePaidAttempt({
    attemptId,
    stripeEventId: event.id,
    stripeEventType: event.type,
    paymentIntentId: paymentIntent,
    sessionChannelNumber: parseSessionChannelNumber(session.metadata?.channel_number),
  });

  if (result.status === "missing_attempt") {
    return NextResponse.json({ error: "Attempt not ready." }, { status: 503 });
  }

  if (result.status === "channel_mismatch") {
    return NextResponse.json({ error: "Invalid session metadata." }, { status: 400 });
  }

  if (shouldRefundConflict(result) && paymentIntent) {
    try {
      const refund = await refundConflictOnce(attemptId, paymentIntent);
      await recordConflictRefundId(attemptId, refund.id);
    } catch {
      return NextResponse.json({ error: "Conflict refund pending." }, { status: 503 });
    }
    return NextResponse.json({
      received: true,
      result,
      user_message: CONFLICT_REFUND_MESSAGE,
    });
  }

  return NextResponse.json({ received: true, result });
}
