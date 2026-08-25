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
import { finalizePaidAttempt } from "./finalize-capture";

export const stripeWebhookRuntime = "nodejs" as const;
export const stripeWebhookDynamic = "force-dynamic" as const;

async function refundConflictOnce(attemptId: string, paymentIntent: string) {
  await getStripe().refunds.create(
    { payment_intent: paymentIntent },
    { idempotencyKey: conflictRefundIdempotencyKey(attemptId) },
  );
}

export async function handleStripeWebhook(request: Request): Promise<NextResponse> {
  const secret = appConfig().stripeWebhookSecret;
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

  const attemptId = session.metadata?.payment_attempt_id;
  if (!attemptId) {
    return NextResponse.json({ error: "Missing attempt metadata." }, { status: 400 });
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
  });

  if (shouldRefundConflict(result) && paymentIntent) {
    await refundConflictOnce(attemptId, paymentIntent);
    return NextResponse.json({
      received: true,
      result,
      user_message: CONFLICT_REFUND_MESSAGE,
    });
  }

  return NextResponse.json({ received: true, result });
}
