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

Enable RLS on every sensitive table. Anon and authenticated must not receive table `SELECT`/`INSERT`/`UPDATE`/`DELETE` on:

`broadcasters`, `channels`, `channel_events`, `payment_attempts`, `processed_stripe_events`, `channel_stats`, `app_settings`, `blocked_domains`, `admin_audit`.

Public reads go through `public_channels`, `public_broadcasters`, and `public_channel_events` only. Those views omit verified emails, Stripe IDs, IPs, user agents, terms records, and internal versions.

`apply_capture` and `refresh_network_leader` are executable by `service_role` only. After a successful capture the database recalculates Network Leader; browsers cannot write `network_leader`.

`channel_stats` has no public view. Analytics stay server-side.

Raw table access from the browser must fail. Service role performs trusted writes.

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
