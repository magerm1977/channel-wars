# Architecture

Channel Wars is a Next.js App Router app, **portable between Vercel and self-hosted Docker**. Spectators read a tiny cached public state payload. Money-changing writes are server-only and strongly consistent. There is no dependency on Vercel Edge, KV, or queues. Optional price decay runs lazily on public-state/checkout reads (no cron required).

```text
Visitors
   ↓
Cloudflare (DNS, CDN, DDoS, WAF, bots, rate limits)
   ↓
Vercel initially
   or later: VPS / Docker / Nginx → Next.js
   ↓
Supabase + Stripe
```

Migration is primarily a Cloudflare origin/DNS change. Channel ownership does not move.

Tuning a channel is client-side against already-loaded public state. Spectators must not hit Supabase per channel change.

Operational modes: `normal`, `defense`, `lockdown`. Checkout creation always goes through `assertPurchasesEnabled()`.

## Emergency high-traffic procedure

See README. Degrade writes (defense/lockdown, pause purchases, cache longer, drop analytics) before accepting an unbounded host bill.

## Public reads

`loadPublicState()` builds:

- 69 channel summaries
- Original 69 progress
- Network Leader
- top broadcaster ranks
- top channel values

`GET /api/public-state` is cacheable (about 5–15s in normal mode; longer in defense/lockdown). After a capture, origin cache is invalidated and `revalidatePath` runs. Clients poll the cached endpoint. No Realtime subscriptions for public visitors. If Supabase is down, stale public state may be served as `degraded`; if nothing is cached, the UI is `unavailable` and must not look like a fake unclaimed land rush.

Demo mode (no Supabase) returns empty unclaimed channels. No fabricated activity.

## Writes / payments

1. Browser POSTs `/api/checkout` with identity fields and terms acceptance. **Price and version are loaded from Postgres**, not trusted from the client.
2. Server inserts `payment_attempts` with `expected_version` and `expected_price_cents`.
3. Stripe Checkout collects payment.
4. `checkout.session.completed` webhook verifies the signature.
5. `apply_capture` locks the channel row and updates only if version + price still match.
6. Duplicate Stripe event IDs are ignored via `processed_stripe_events` after the payment attempt row is locked. A missing attempt does not consume the event ID.
7. Conflicts mark the attempt `conflict_refund` and Stripe refunds because placement could not be delivered. Webhook retries keep using `cw_refund_{attemptId}` until `stripe_refund_id` is stored.
8. After 30+ days without a successful capture, escalated `next_capture_price_cents` steps back down the fixed ladder (lazy on public-state/checkout). Floor stays $5. No pay-to-defend.

Outbound `/go` and `/x` record occupancy visits and emit a Vercel Analytics `broadcaster_click` event. The live EBS ticker and Channel Guide link through those routes so clicks count.

Original Broadcaster is `coalesce(original_broadcaster_id, buyer)` and never overwritten.

## Network Leader

Computed server-side after a successful capture:

1. Most channels currently owned
2. Highest combined current value
3. Incumbent retains a true tie; otherwise earliest standing

Requires at least 2 channels. The CRT badge shows the leader’s name on every channel.

## Analytics

Impressions are sampled and buffered in memory, then flushed in batches. Clicks are more valuable and may be recorded more completely. Analytics never blocks UX or checkout. Defense/lockdown can disable impression analytics.

## Outbound links

`/go/[number]` and `/x/[number]` resolve stored destinations only. Query-string redirects are rejected. `javascript:` / `data:` / `file:` URLs never persist.
