# Channel Wars

Retro advertising game: **69 channels. Claim one. Attack another. Control the most and your name goes on the TV.**

Live product target: [channelwars.lol](https://channelwars.lol)

Channel Wars is **intentionally portable between Vercel and self-hosted Docker**. Same app: `npm run build && npm run start` on Linux, or the production container. Supabase and Stripe stay outside the web host. A traffic spike or attack should degrade writes before it creates an uncontrolled hosting bill.

## Local setup

```bash
npm install
cp .env.example .env.local
npm test
npm run dev
```

With `DEMO_MODE=true` (or no Supabase URL) the site renders all 69 channels as unclaimed static. No fake advertisers.

## Supabase

1. Create a project. Do not seed demo advertisers.
2. Run `supabase/migrations/001_init.sql`, then `002_storage.sql`, in the SQL editor.
3. Run `supabase/verify.sql`. Expect 69 unclaimed channels, no broadcasters, and anon limited to the public views.
4. Anon/authenticated may `SELECT` `public_channels`, `public_broadcasters`, and `public_channel_events` only.

## Stripe

1. Use test mode keys.
2. Webhook endpoint (production): `https://www.channelwars.lol/api/webhooks/stripe`. Do not use the non-www host; Vercel 308-redirects it and Stripe webhook delivery fails.
3. Subscribe to `checkout.session.completed`.
4. Ownership changes **only** in the webhook → `apply_capture` RPC. The success URL is not authoritative.

## Node / Docker (non-Vercel)

```bash
npm run build
npm run start
```

Docker (no Postgres in compose — Supabase is external):

```bash
docker compose -f docker-compose.production.yml up -d --build
curl -fsS http://127.0.0.1:3000/api/health
```

See `docs/VPS-MIGRATION.md` for Cloudflare origin protection, nginx, Stripe webhooks, and rollback.

## Emergency high-traffic procedure

1. Verify the traffic source (real viewers vs attack).
2. Turn on stricter Cloudflare protections (WAF, bot fight, challenge, cache).
3. Enable **DEFENSE** mode (`APP_MODE=defense` or admin runtime flag).
4. Pause purchases if payment endpoints are under attack (`PURCHASES_ENABLED=false` or admin pause). Checkout returns: *Broadcast purchases are temporarily paused. The network remains online.*
5. Increase public cache TTL (defense/lockdown TTLs).
6. Disable nonessential analytics and uploads.
7. Verify Supabase health separately from spectator traffic.
8. Watch Stripe payment flow separately from CDN hits.
9. If Vercel spend is rising unexpectedly, enable **LOCKDOWN** or move the Cloudflare origin to a prepared VPS. Keep Vercel as rollback until confident.
10. Never disable security controls merely to keep the site writable.

**A DDoS or viral spike must be allowed to reduce functionality before it is allowed to create an uncontrolled hosting bill.**

## Vercel

- Root directory: this repo
- Env vars from `.env.example` (never commit secrets)
- Set `DEMO_MODE=false` in production

## Cloudflare

Put Cloudflare in front of Vercel.

- Cache `GET /` and `GET /api/public-state` (TTL 5–15s)
- Bypass cache for `/api/checkout`, `/api/upload`, `/api/webhooks/stripe`, `/api/admin/*`
- Rate-limit POSTs far more strictly than channel surfing GETs
- Do not rate-limit ordinary channel tuning aggressively

## Test mode workflow

1. `DEMO_MODE=true` for CRT/UI work.
2. Stripe test + Supabase staging for claim/capture.
3. Pay with Stripe test cards.
4. Confirm webhook `captured` and that a second overlapping payment refunds.

## Production checklist

- [ ] All 69 channels seeded, no fake advertisers
- [ ] RLS verified (anon cannot update ownership)
- [ ] Stripe webhook signing secret set
- [ ] `APP_URL` is the public HTTPS origin
- [ ] Admin secret is long and only server-side
- [ ] Purchases can be paused from `/admin`
- [ ] Legal pages reviewed
- [ ] OG images load for `/channel/42`

## Security notes

See `docs/SECURITY.md`. Never ship `SUPABASE_SERVICE_ROLE_KEY` to the browser.

## Pause / rollback

1. `/admin` → pause purchases or read-only.
2. Stripe dashboard: disable the payment link / webhook if needed.
3. Vercel rollback to previous deployment.
4. Frozen channels remain readable.

The game does not end if one broadcaster controls 69/69. Every channel stays capturable at its next displayed price.
