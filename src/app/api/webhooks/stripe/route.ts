import { handleStripeWebhook } from "@/lib/stripe-webhook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Stripe delivery must not be IP-rate-limited. Signature verification is the gate. */

export async function POST(request: Request) {
  return handleStripeWebhook(request);
}
