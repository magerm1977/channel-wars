import type { NextConfig } from "next";
import { PRODUCTION_CSP } from "./src/lib/security-headers";

const nextConfig: NextConfig = {
  // Standalone is for Docker/VPS. Vercel traces its own output and fails if this is set.
  ...(process.env.VERCEL ? {} : { output: "standalone" as const }),
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co" },
      { protocol: "https", hostname: "*.supabase.in" },
    ],
  },
  async headers() {
    if (process.env.NODE_ENV !== "production") {
      return [];
    }
    return [
      ...(process.env.VERCEL
        ? []
        : [
            {
              source: "/_next/static/:path*",
              headers: [
                { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
              ],
            },
          ]),
      {
        source: "/og/channel/:path*",
        headers: [
          { key: "Cache-Control", value: "public, s-maxage=30, stale-while-revalidate=120" },
        ],
      },
      {
        source: "/api/checkout",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/upload",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/stats",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/stripe/webhook",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/webhooks/stripe",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/admin/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/api/health",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Content-Security-Policy",
            value: PRODUCTION_CSP,
          },
        ],
      },
    ];
  },
};

export default nextConfig;
