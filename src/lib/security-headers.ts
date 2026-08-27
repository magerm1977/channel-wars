/**
 * Production CSP must allow Next.js hydration.
 * `script-src 'self'` alone blocks the inline bootstrap scripts Next injects,
 * so production HTML paints but click handlers never attach.
 */
export const PRODUCTION_CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob: https:",
  "media-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://va.vercel-scripts.com",
  "connect-src 'self' https://api.stripe.com https://*.supabase.co https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "frame-src https://js.stripe.com",
  "object-src 'none'",
  "base-uri 'self'",
].join("; ");

export const TV_STATIC_SOUND_SRC = "/sounds/tv-static.mp3";
