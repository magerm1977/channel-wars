import Stripe from "stripe";
import { appConfig } from "./config";

let stripe: Stripe | null = null;

export function getStripe(): Stripe {
  const { stripeSecretKey } = appConfig();
  if (!stripeSecretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured");
  }
  if (!stripe) {
    stripe = new Stripe(stripeSecretKey);
  }
  return stripe;
}

export function stripePaymentSettings(amountCents: number) {
  const { verification } = appConfig();
  const require3ds = amountCents >= verification.threeDSecureCents;
  return {
    enhancedRadar: amountCents >= verification.enhancedRadarCents,
    require3ds,
    strongVerification: amountCents >= verification.strongVerificationCents,
    manualReview: amountCents >= verification.manualReviewCents,
  };
}

