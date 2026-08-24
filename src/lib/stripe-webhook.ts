import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { appConfig } from "./config";
import { getStripe } from "./stripe";
import { finalizePaidAttempt } from "./finalize-capture";

export const stripeWebhookRuntime = "nodejs" as const;
export const stripeWebhookDynamic = "force-dynamic" as const;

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

  if (result.status === "conflict" && paymentIntent) {
    await getStripe().refunds.create({ payment_intent: paymentIntent });
  }

  return NextResponse.json({ received: true, result });
}
