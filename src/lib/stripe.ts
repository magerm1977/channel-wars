import Stripe from "stripe";
import { appConfig } from "./config";

/**
 * Stripe Tax + Managed Payments product tax code for Channel Wars placement.
 *
 * Closest advertising codes on Stripe Tax
 * (https://docs.stripe.com/tax/tax-codes):
 * - txcd_10701000 Website Advertising (online ads; digital products)
 * - txcd_20060002 Advertising Services (professional services)
 * Live Checkout with Managed Payments rejects those as ineligible.
 * Marketing/consulting services are unsupported:
 * https://docs.stripe.com/payments/managed-payments/eligibility
 *
 * Eligible code used: txcd_10000000
 * "General - Electronically Supplied Services" — digital service provided
 * mainly through the internet with minimal human involvement. This is the
 * documented catch-all on the Managed Payments eligible list when a more
 * specific software/cloud/hosting code does not apply:
 * https://docs.stripe.com/payments/managed-payments/eligibility#product-tax-code-requirements
 *
 * Attached on Checkout `price_data.product_data.tax_code` per
 * https://docs.stripe.com/tax/products-prices-tax-codes-tax-behavior
 * and https://docs.stripe.com/payments/managed-payments/update-checkout
 */
export const STRIPE_PLACEMENT_TAX_CODE = "txcd_10000000";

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

