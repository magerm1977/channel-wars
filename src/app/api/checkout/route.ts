import { NextResponse } from "next/server";
import { isDemoMode, stripeConfigured, appConfig } from "@/lib/config";
import * as DevFixtures from "@/lib/dev-fixtures";
import { loadPublicState } from "@/lib/public-state";
import { parsedDestinations, checkoutPayloadSchema, slugFromName } from "@/lib/validation";
import { shouldReuseBroadcaster } from "@/lib/checkout-broadcaster";
import { TERMS_VERSION } from "@/lib/terms";
import { getServiceClient } from "@/lib/supabase/admin";
import { getStripe, stripePaymentSettings, STRIPE_PLACEMENT_TAX_CODE } from "@/lib/stripe";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  assertPurchasesEnabled,
  expensiveRateLimits,
  PurchasesDisabledError,
  PURCHASES_PAUSED_MESSAGE,
} from "@/lib/ops";
import { isTrustedUploadPath } from "@/lib/logo-ingest";
import { isBlockedHost, hostFromUrl } from "@/lib/urls";
import {
  CHECKOUT_START_FAILED_MESSAGE,
  CHECKOUT_STALE_MESSAGE,
  checkoutIdempotencyKey,
  liveChannelMatchesAttempt,
  stripeAmountFromChannel,
} from "@/lib/checkout-authority";
import { applyDuePriceDecays } from "@/lib/apply-price-decay";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const ip = clientIp(request.headers);
  const limits = expensiveRateLimits().checkout;
  const limited = rateLimit(`checkout:${ip}`, limits.limit, limits.windowMs);
  if (!limited.ok) {
    return NextResponse.json(
      { error: "Too many checkout attempts. Wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.max(1, Math.ceil(limited.retryAfterMs / 1000))),
          "Cache-Control": "no-store",
        },
      },
    );
  }

  if (!stripeConfigured() || isDemoMode()) {
    if (DevFixtures.demoPurchasesEnabled()) {
      return NextResponse.json({
        demo: true,
        message: "Demo checkout only. No payment was taken.",
      });
    }
    return NextResponse.json({ error: DevFixtures.CHECKOUT_UNAVAILABLE_MESSAGE }, { status: 503 });
  }

  try {
    assertPurchasesEnabled();
  } catch (error) {
    if (error instanceof PurchasesDisabledError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  const json = await request.json().catch(() => null);
  const parsed = checkoutPayloadSchema.safeParse({
    ...json,
    termsAccepted: json?.termsAccepted === true,
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid checkout details." },
      { status: 400 },
    );
  }

  const payload = parsed.data;
  if (payload.termsVersion !== TERMS_VERSION) {
    return NextResponse.json({ error: "Please refresh and accept the current terms." }, { status: 400 });
  }

  const dest = parsedDestinations(payload);
  const supabase = getServiceClient();
  try {
    await applyDuePriceDecays();
  } catch {
    /* never block checkout on decay */
  }
  const state = await loadPublicState();
  if (state.availability === "unavailable") {
    return NextResponse.json({ error: PURCHASES_PAUSED_MESSAGE }, { status: 503 });
  }
  if (state.flags.readOnly || state.flags.purchasesPaused) {
    return NextResponse.json({ error: PURCHASES_PAUSED_MESSAGE }, { status: 403 });
  }

  const { data: channel, error: channelError } = await supabase
    .from("channels")
    .select("id, number, owner_broadcaster_id, version, next_capture_price_cents, frozen")
    .eq("number", payload.channelNumber)
    .single();

  if (channelError || !channel) {
    return NextResponse.json({ error: "Unknown channel." }, { status: 404 });
  }
  if (channel.frozen) {
    return NextResponse.json({ error: "This channel is frozen." }, { status: 403 });
  }
  if (!channel.owner_broadcaster_id && state.flags.claimsPaused) {
    return NextResponse.json({ error: "Original claims are paused." }, { status: 403 });
  }
  if (channel.owner_broadcaster_id && state.flags.capturesPaused) {
    return NextResponse.json({ error: "Captures are paused." }, { status: 403 });
  }

  const { data: blocked } = await supabase.from("blocked_domains").select("domain");
  const blockedList = (blocked ?? []).map((row) => row.domain);
  if (dest.websiteUrl) {
    const host = hostFromUrl(dest.websiteUrl);
    if (host && isBlockedHost(host, blockedList)) {
      return NextResponse.json({ error: "That destination is not allowed." }, { status: 400 });
    }
  }

  let logoUrl: string | null = null;
  try {
    if (isTrustedUploadPath(payload.logoPath)) {
      const { data } = supabase.storage.from(appConfig().logoBucket).getPublicUrl(payload.logoPath);
      logoUrl = data.publicUrl;
    }
  } catch {
    logoUrl = null;
  }

  const slugBase = slugFromName(payload.name);
  const slug = `${slugBase}-${Math.random().toString(36).slice(2, 6)}`;

  const { data: existingRows } = await supabase
    .from("broadcasters")
    .select("id, status, name")
    .eq("verified_email", payload.email.toLowerCase());

  const existingList = existingRows ?? [];
  if (existingList.some((row) => row.status === "disabled" || row.status === "removed")) {
    return NextResponse.json({ error: "This broadcaster cannot purchase placement." }, { status: 403 });
  }

  const matching = existingList.find((row) => shouldReuseBroadcaster(row.name, payload.name));
  let broadcasterId = matching?.id as string | undefined;
  if (broadcasterId) {
    await supabase
      .from("broadcasters")
      .update({
        name: payload.name,
        tagline: payload.tagline || null,
        website_url: dest.websiteUrl,
        x_handle: dest.xHandle,
        logo_url: logoUrl ?? undefined,
        updated_at: new Date().toISOString(),
      })
      .eq("id", broadcasterId);
  } else {
    const { data: created, error: createError } = await supabase
      .from("broadcasters")
      .insert({
        slug,
        name: payload.name,
        tagline: payload.tagline || null,
        website_url: dest.websiteUrl,
        x_handle: dest.xHandle,
        logo_url: logoUrl,
        verified_email: payload.email.toLowerCase(),
      })
      .select("id")
      .single();
    if (createError || !created) {
      return NextResponse.json({ error: "Could not create broadcaster." }, { status: 500 });
    }
    broadcasterId = created.id;
  }

  const { data: attempt, error: attemptError } = await supabase
    .from("payment_attempts")
    .insert({
      broadcaster_id: broadcasterId,
      channel_id: channel.id,
      expected_version: channel.version,
      expected_price_cents: channel.next_capture_price_cents,
      terms_version: TERMS_VERSION,
      terms_accepted_at: new Date().toISOString(),
      client_ip: ip,
      user_agent: request.headers.get("user-agent"),
      status: "pending",
    })
    .select("id")
    .single();

  if (attemptError || !attempt) {
    return NextResponse.json({ error: "Could not start payment." }, { status: 500 });
  }

  const { data: liveChannel } = await supabase
    .from("channels")
    .select("id, number, owner_broadcaster_id, version, next_capture_price_cents, frozen")
    .eq("id", channel.id)
    .single();

  if (
    !liveChannel ||
    !liveChannelMatchesAttempt(
      {
        frozen: Boolean(liveChannel.frozen),
        version: liveChannel.version,
        next_capture_price_cents: liveChannel.next_capture_price_cents,
      },
      { version: channel.version, priceCents: channel.next_capture_price_cents },
    )
  ) {
    await supabase
      .from("payment_attempts")
      .update({ status: "failed", finalized_at: new Date().toISOString() })
      .eq("id", attempt.id);
    return NextResponse.json({ error: CHECKOUT_STALE_MESSAGE }, { status: 409 });
  }

  let amount: number;
  try {
    amount = stripeAmountFromChannel({
      frozen: Boolean(liveChannel.frozen),
      version: liveChannel.version,
      next_capture_price_cents: liveChannel.next_capture_price_cents,
    });
  } catch {
    await supabase
      .from("payment_attempts")
      .update({ status: "failed", finalized_at: new Date().toISOString() })
      .eq("id", attempt.id);
    return NextResponse.json({ error: CHECKOUT_START_FAILED_MESSAGE }, { status: 503 });
  }
  const verify = stripePaymentSettings(amount);
  const appUrl = appConfig().appUrl.replace(/\/$/, "");
  const stripe = getStripe();

  try {
    const session = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        customer_email: payload.email.toLowerCase(),
        success_url: `${appUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&ch=${channel.number}`,
        cancel_url: `${appUrl}/channel/${channel.number}`,
        metadata: {
          payment_attempt_id: attempt.id,
          channel_number: String(channel.number),
        },
        payment_intent_data: {
          metadata: {
            payment_attempt_id: attempt.id,
            channel_number: String(channel.number),
          },
        },
        payment_method_options: verify.require3ds
          ? { card: { request_three_d_secure: "any" } }
          : undefined,
        line_items: [
          {
            quantity: 1,
            price_data: {
              currency: "usd",
              unit_amount: amount,
              product_data: {
                name: `CH${channel.number} promotional placement`,
                description:
                  "Temporary advertising placement on Channel Wars. Not an investment. Placement can be captured by another broadcaster at the next displayed price.",
                tax_code: STRIPE_PLACEMENT_TAX_CODE,
              },
            },
          },
        ],
      },
      { idempotencyKey: checkoutIdempotencyKey(attempt.id) },
    );

    await supabase
      .from("payment_attempts")
      .update({
        stripe_checkout_session_id: session.id,
        status: "checkout_created",
      })
      .eq("id", attempt.id);

    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error(error);
    if (process.env.NODE_ENV !== "production") {
      const detail = error instanceof Error ? error.message : "Stripe checkout failed.";
      return NextResponse.json(
        { error: `Stripe checkout failed: ${detail}` },
        { status: 503 },
      );
    }
    return NextResponse.json({ error: CHECKOUT_START_FAILED_MESSAGE }, { status: 503 });
  }
}
