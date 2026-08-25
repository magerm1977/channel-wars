# Channel Wars — live launch checklist

Do not run a real charge from application code. Do not paste secret values into tickets or chat.

## Migrations still to apply (SQL editor, in order)

If not already applied on production:

1. `supabase/migrations/003_security_invoker_views.sql` (if views are still owner-definer)
2. `supabase/migrations/004_occupancy_visits.sql`
3. `supabase/migrations/005_channel_holding_timestamps.sql` (`held_since`, no price change)
4. `supabase/migrations/006_webhook_capture_reliability.sql` (**new** — conflict-refund retries, do not poison Stripe event IDs on missing attempts)

Then, only with explicit approval: `supabase/reset_prelaunch_test_data.sql` and `supabase/verify_prelaunch_reset.sql`.

## Vercel Production environment — names only

| Name | Role |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public origin (`https://channelwars.lol`) |
| `APP_URL` | Server origin (same as public) |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Anon key (public views only) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server writes / Storage / RPCs |
| `SUPABASE_LOGO_BUCKET` | `logos` |
| `STRIPE_SECRET_KEY` | Live secret when going live (`sk_live_…`) — never `NEXT_PUBLIC_` |
| `STRIPE_WEBHOOK_SECRET` | Live webhook signing secret (`whsec_…`) |
| `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | Live publishable key if used in UI (Checkout is hosted; secret stays server-only) |
| `ADMIN_SECRET` | Admin cookie HMAC |
| `DEMO_MODE` | `false` |
| `ENABLE_DEMO_PURCHASES` | `false` |
| `ENABLE_DEV_SHOWCASE` | `false` (ignored in `NODE_ENV=production` anyway) |
| `APP_MODE` | `normal` |
| `PURCHASES_ENABLED` | `true` |
| `UPLOADS_ENABLED` | `true` |
| `ANALYTICS_ENABLED` | `true` |
| `PUBLIC_CACHE_SECONDS` / `PUBLIC_STATE_TTL_SECONDS` | `10` (or similar) |
| `VERIFY_ENHANCED_RADAR_CENTS` | optional |
| `VERIFY_3DS_CENTS` | optional |
| `VERIFY_STRONG_CENTS` | optional |
| `VERIFY_MANUAL_REVIEW_CENTS` | optional |

## Stripe live configuration (manual)

1. Switch Vercel `STRIPE_SECRET_KEY` and `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` to live keys. Do not commit them.
2. Create a live webhook endpoint: `https://www.channelwars.lol/api/webhooks/stripe`. Do not use the non-www host; Vercel 308-redirects it and Stripe webhook delivery fails. The `/api/stripe/webhook` alias is also wired but is not the documented production URL.
3. Events: `checkout.session.completed`, `charge.dispute.created`.
4. Put the live `whsec_…` in `STRIPE_WEBHOOK_SECRET`.
5. Confirm Managed Payments / Tax still use tax code `txcd_10000000` on Checkout `price_data`.
6. Redeploy Production after env changes.

## Security that is config, not code

- Vercel env flags above
- Stripe Dashboard webhook URL + live signing secret
- Cloudflare (if used): cache anonymous GETs; do not rate-limit Stripe’s webhook IPs as if they were checkout
- Supabase: service role never in the browser; apply pending migrations; RLS already in repo
- Storage `logos` bucket: public read, no anon write, 1 MB, PNG/JPEG/WebP

## Visitor analytics (already in code)

Sampled `impressions` / `page_views` via buffered `/api/stats`. Not shown as a public “viewers tuned in” counter. Separate from advertiser **VISITS SENT** (occupancy outbound clicks).

## One real $5 live test (manual)

1. Empty $5 channel on https://channelwars.lol
2. Legitimate advertiser fields + terms
3. Real card, $5 Checkout
4. Confirm live Stripe payment
5. Confirm signed production webhook (`checkout.session.completed`, `paid`)
6. `payment_attempts.status = captured`
7. Owner + Original Broadcaster = that advertiser
8. `current_value_cents = 500`, `next_capture_price_cents = 1000`, `held_since` set
9. Occupancy Visits Sent = 0
10. Logo or initials
11. LIVE FROM THE NETWORK shows the claim
12. Public cache refresh (wait ~10s or admin revalidate / redeploy)
13. Funds in Stripe live balance

Browser success (`SIGNAL PENDING`) is not proof. Webhook + database are.
