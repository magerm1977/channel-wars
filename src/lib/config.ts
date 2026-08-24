function optional(name: string, fallback = ""): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") return fallback;
  return value.trim();
}

function envText(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

function toAbsoluteUrl(urlOrHost: string): string {
  const trimmed = urlOrHost.trim().replace(/\/$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function resolvePublicAppUrl(): string {
  const explicit = envText("APP_URL") ?? envText("NEXT_PUBLIC_APP_URL");
  if (explicit) return toAbsoluteUrl(explicit);
  const vercel = envText("VERCEL_PROJECT_PRODUCTION_URL") ?? envText("VERCEL_URL");
  if (vercel) return toAbsoluteUrl(vercel);
  if (process.env.NODE_ENV === "production") return "https://channelwars.lol";
  return "http://localhost:3000";
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function boolEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined || raw === "") return fallback;
  return ["1", "true", "yes", "on"].includes(raw.toLowerCase());
}

function floatEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseFloat(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export type AppMode = "normal" | "defense" | "lockdown";

function parseAppMode(raw: string | undefined): AppMode {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return "normal";
  if (value === "defense" || value === "lockdown" || value === "normal") return value;
  throw new Error(`Invalid APP_MODE "${raw}". Use normal, defense, or lockdown.`);
}

export function isDemoMode(): boolean {
  return boolEnv("DEMO_MODE", false) || !process.env.NEXT_PUBLIC_SUPABASE_URL;
}

export function appConfig() {
  const publicCacheSeconds = intEnv(
    "PUBLIC_CACHE_SECONDS",
    intEnv("PUBLIC_STATE_TTL_SECONDS", 10),
  );
  return {
    appUrl: resolvePublicAppUrl(),
    publicStateTtlSeconds: publicCacheSeconds,
    supabaseUrl: optional("NEXT_PUBLIC_SUPABASE_URL"),
    supabaseAnonKey: optional("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    supabaseServiceRoleKey: optional("SUPABASE_SERVICE_ROLE_KEY"),
    stripeSecretKey: optional("STRIPE_SECRET_KEY"),
    stripeWebhookSecret: optional("STRIPE_WEBHOOK_SECRET"),
    stripePublishableKey: optional("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"),
    adminSecret: optional("ADMIN_SECRET"),
    logoBucket: optional("SUPABASE_LOGO_BUCKET", "logos"),
    envMode: parseAppMode(process.env.APP_MODE),
    purchasesEnabled: boolEnv("PURCHASES_ENABLED", true),
    uploadsEnabled: boolEnv("UPLOADS_ENABLED", true),
    analyticsEnabled: boolEnv("ANALYTICS_ENABLED", true),
    publicCacheSeconds,
    defenseCacheSeconds: intEnv("DEFENSE_CACHE_SECONDS", 60),
    lockdownCacheSeconds: intEnv("LOCKDOWN_CACHE_SECONDS", 120),
    analyticsImpressionSample: Math.min(
      1,
      Math.max(0, floatEnv("ANALYTICS_IMPRESSION_SAMPLE", 0.1)),
    ),
    verification: {
      enhancedRadarCents: intEnv("VERIFY_ENHANCED_RADAR_CENTS", 10_000),
      threeDSecureCents: intEnv("VERIFY_3DS_CENTS", 50_000),
      strongVerificationCents: intEnv("VERIFY_STRONG_CENTS", 100_000),
      manualReviewCents: intEnv("VERIFY_MANUAL_REVIEW_CENTS", 500_000),
    },
    uploads: {
      maxBytes: intEnv("LOGO_MAX_BYTES", 1_000_000),
    },
  };
}

export function isProductionBuild(): boolean {
  return process.env.NEXT_PHASE === "phase-production-build";
}

export function validateEnv(): void {
  parseAppMode(process.env.APP_MODE);
  const ttl = appConfig().publicCacheSeconds;
  if (ttl < 5 || ttl > 60) {
    throw new Error("PUBLIC_CACHE_SECONDS must be between 5 and 60.");
  }
  if (appConfig().defenseCacheSeconds < ttl) {
    throw new Error("DEFENSE_CACHE_SECONDS must be >= PUBLIC_CACHE_SECONDS.");
  }
  if (appConfig().lockdownCacheSeconds < appConfig().defenseCacheSeconds) {
    throw new Error("LOCKDOWN_CACHE_SECONDS must be >= DEFENSE_CACHE_SECONDS.");
  }
}

export function requireServerConfig() {
  return {
    ...appConfig(),
    supabaseUrl: required("NEXT_PUBLIC_SUPABASE_URL"),
    supabaseAnonKey: required("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    supabaseServiceRoleKey: required("SUPABASE_SERVICE_ROLE_KEY"),
  };
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
