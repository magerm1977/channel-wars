# Security

## Non-negotiable rules

1. Never trust the browser for channel price.
2. Never trust the browser for channel ownership.
3. Never transfer a channel because the Stripe success page loaded.
4. Only a verified Stripe webhook may finalize captures.
5. Captures must be atomic (`UPDATE ... WHERE version = expected_version` inside one function).
6. Webhooks must be idempotent (`processed_stripe_events`).
7. Original Broadcaster is write-once.
8. Service-role keys never go to the browser.
9. Do not fabricate traffic or revenue.
10. Do not render advertiser HTML/JS/iframes.
11. Cache public reads; keep payment writes strongly consistent.
12. Keep an append-only `channel_events` ledger.

## RLS

Enable RLS on every sensitive table. Anon and authenticated have **no** INSERT/UPDATE/DELETE policies.

Public reads use `public_channels`, `public_broadcasters`, and `public_channel_events` with `security_invoker = true` (Supabase linter). Those views run as the caller, so callers receive **column-level SELECT** only on sanitized fields:

- `broadcasters`: identity/public profile columns, not `verified_email` or `stripe_customer_id`
- `channels`: public board columns, not `version`
- `channel_events`: spectator fields, not Stripe IDs, IP, user agent, terms, metadata, or versions

RLS SELECT policies:

- active broadcasters only
- all channel rows (the public board)
- channel events without extra sensitive columns

No SELECT grants or policies on `payment_attempts`, `processed_stripe_events`, `channel_stats`, `app_settings`, `blocked_domains`, or `admin_audit`.

`apply_capture`, `refresh_network_leader`, and `increment_channel_stat` are executable by `service_role` only.

Direct `SELECT *` on raw tables fails for anon because ungranted columns exist. Prefer the public views from the anon key.

## Uploads

PNG/JPEG/WebP only. SVG rejected. MIME + size checked. Images re-encoded with sharp. Stored in a controlled bucket.

## Admin

`/admin` uses an HMAC cookie from `ADMIN_SECRET`. Flag changes happen through `/api/admin/*`, not client-only checks.

## Verification thresholds

Configurable via env (cents):

| Amount | Behavior |
| --- | --- |
| under `VERIFY_ENHANCED_RADAR_CENTS` | normal Checkout / Radar |
| `VERIFY_3DS_CENTS`+ | request 3-D Secure |
| `VERIFY_STRONG_CENTS`+ | stronger verification metadata |
| `VERIFY_MANUAL_REVIEW_CENTS`+ | reserved for manual review rules |

Do not collect government IDs in V1.

## Cloudflare

Cache anonymous GETs. Rate-limit checkout, upload, and admin POSTs. Keep cached homepage available if writes are paused.
