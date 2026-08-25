# VPS migration

Channel Wars is intentionally portable between Vercel and self-hosted Docker. Supabase and Stripe stay external. Hosting is only the Next.js origin.

## Suggested architecture

```text
Visitors
   ↓
Cloudflare
   - DNS
   - CDN
   - DDoS mitigation
   - WAF
   - bot controls
   - rate limits
   ↓
Vercel initially

or later:

Cloudflare
   ↓
VPS / Docker / Nginx
   ↓
Next.js
   ↓
Supabase + Stripe
```

A DDoS or viral spike should reduce writable functionality before it creates an uncontrolled hosting bill.

Initial VPS size for a lightweight origin (Cloudflare absorbs most public/static traffic):

- 2–4 vCPU
- 4–8 GB RAM

Size against **uncached origin** traffic, not total Cloudflare requests.

## Migration procedure

1. Provision the VPS.
2. Install Docker Engine and the Compose plugin.
3. Copy environment variables from Vercel / `.env.example` into a server-side `.env` (never commit secrets).
4. Pull this repository.
5. Run the production container.
6. Verify `GET /api/health`.
7. Configure Cloudflare and origin access (firewall or Tunnel).
8. Change origin routing / DNS (proxied orange cloud).
9. Verify the Stripe webhook still hits `https://www.channelwars.lol/api/webhooks/stripe`. Do not use the non-www host; Vercel 308-redirects it and Stripe webhook delivery fails. If Cloudflare stays in front, keep this www URL.
10. Monitor origin CPU, 5xx, Stripe events, and Supabase.
11. Keep Vercel available temporarily for rollback.
12. Remove the old origin after a confidence period.

No database migration is required. Channel ownership and payment history stay in Supabase.

## Docker

On the VPS (Debian/Ubuntu example):

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl
# Install Docker using Docker's documented convenience script or distro packages.
# Warning: do not paste unaudited scripts on a production host without review.
```

Then:

```bash
cp .env.example .env
# edit .env — DEMO_MODE=false, APP_MODE=normal, real secrets
docker compose -f docker-compose.production.yml up -d --build
curl -fsS http://127.0.0.1:3000/api/health
```

The compose file does **not** run Postgres. Supabase remains the database.

## Nginx

Copy `deploy/nginx/channelwars.conf.example` into `/etc/nginx/sites-available/`, enable it, and reload nginx.

Point nginx at the container port (`APP_PORT`, default 3000).

The VPS origin should not normally be exposed directly to arbitrary Internet traffic.

## Cloudflare DNS / proxy

1. Create an A/AAAA record for `channelwars.lol` (and `www` if used).
2. Keep the proxy enabled (orange cloud).
3. Cache `GET /` and `GET /api/public-state` (5–15s normally; longer in DEFENSE/LOCKDOWN).
4. Bypass cache for `/api/checkout`, `/api/upload`, `/api/stripe/webhook`, `/api/webhooks/stripe`, `/api/admin/*`, `/api/health`.
5. Cache `/_next/static/*` as immutable.

Suggested rate limits (Cloudflare custom rules / rate limiting):

| Path | Policy |
| --- | --- |
| Checkout creation `POST /api/checkout` | Small number per IP per minute (e.g. 5) |
| Uploads `POST /api/upload` | Strict (e.g. 3–5 / minute) |
| Admin `/api/admin/*` | Very strict + authentication |
| Login/email verification | Strict |
| Share-card `GET /og/*` | Moderate if origin-generated |
| Public state GET | Normally CDN cached — do not aggressively rate-limit |
| Channel tuning | No extra origin request after public state loads |

Do not put Cloudflare zone secrets in the browser bundle.

## TLS

Prefer TLS at Cloudflare. Origin options:

- Cloudflare Tunnel (origin has no public 443)
- Authenticated Origin Pulls + origin certificate
- Full (strict) SSL to nginx with a valid cert

## Prevent origin bypass

Attackers must not hit the VPS while skipping Cloudflare.

Options:

1. **Firewall HTTP/HTTPS to Cloudflare IP ranges** where practical. Download current ranges from Cloudflare’s published lists. **Do not blindly automate firewall changes** — a typo can lock you out of SSH and HTTP. Apply from console access, keep SSH on a separate allowlist (your admin IPs), and test in a second session before disconnecting.
2. **Cloudflare Tunnel** so the VPS has no public web ports.
3. Keep **SSH restricted** (key-only, non-default port optional, allowlist). Never expose SSH through Cloudflare HTTP.
4. Never expose Supabase service-role credentials through the frontend.

Example ufw sketch (**review before running; this can lock you out**):

```bash
# WARNING: only do this when you have console access and have confirmed SSH still works.
# sudo ufw default deny incoming
# sudo ufw allow from YOUR.ADMIN.IP to any port 22
# then allow Cloudflare IPv4/IPv6 ranges to 80/443
# sudo ufw enable
```

## Health verification

```bash
curl -fsS https://channelwars.lol/api/health
# Authenticated deeper check (admin cookie or bearer):
curl -fsS -H "Authorization: Bearer $ADMIN_SECRET" https://channelwars.lol/api/health/deep
```

`/api/health` must not return secrets, Stripe keys, or database URLs.

## Stripe webhooks

Raw body + `stripe-signature` verification runs on the Node.js runtime (`request.text()` + `constructEvent`). That works the same on Vercel and Docker.

If the public hostname stays `channelwars.lol` behind Cloudflare, you usually **do not** change the Stripe destination. If you temporarily dual-run origins, keep a single webhook URL on the Cloudflare hostname.

## Rollback

1. Point Cloudflare origin/DNS back to Vercel.
2. Confirm `/api/health` and a Stripe test webhook.
3. Leave Docker running or stop it after Vercel is healthy.

Do not migrate data back — there is nothing to migrate.

## Emergency high-traffic procedure

See README. Never disable security controls merely to keep the site writable.
