import { appConfig, type AppMode } from "./config";

export type { AppMode };

export const PURCHASES_PAUSED_MESSAGE =
  "Broadcast purchases are temporarily paused. The network remains online.";

export const UPLOADS_PAUSED_MESSAGE = "Uploads are temporarily paused.";

export class PurchasesDisabledError extends Error {
  constructor(message = PURCHASES_PAUSED_MESSAGE) {
    super(message);
    this.name = "PurchasesDisabledError";
  }
}

export class UploadsDisabledError extends Error {
  constructor(message = UPLOADS_PAUSED_MESSAGE) {
    super(message);
    this.name = "UploadsDisabledError";
  }
}

export type RuntimeOps = {
  mode?: AppMode;
  purchasesEnabled?: boolean;
  uploadsEnabled?: boolean;
  analyticsEnabled?: boolean;
};

let runtime: RuntimeOps = {};

export function setRuntimeOps(next: RuntimeOps) {
  runtime = { ...runtime, ...next };
}

export function resetRuntimeOps() {
  runtime = {};
}

function stricterMode(a: AppMode, b: AppMode): AppMode {
  const rank = { normal: 0, defense: 1, lockdown: 2 };
  return rank[a] >= rank[b] ? a : b;
}

export function resolveAppMode(): AppMode {
  const envMode = appConfig().envMode;
  const override = runtime.mode ?? "normal";
  return stricterMode(envMode, override);
}

export function purchasesEnabled(): boolean {
  if (resolveAppMode() === "lockdown") return false;
  if (!appConfig().purchasesEnabled) return false;
  if (runtime.purchasesEnabled === false) return false;
  return true;
}

export function uploadsEnabled(): boolean {
  if (resolveAppMode() === "lockdown") return false;
  if (!appConfig().uploadsEnabled) return false;
  if (runtime.uploadsEnabled === false) return false;
  return true;
}

export function analyticsEnabled(): boolean {
  if (resolveAppMode() === "lockdown") return false;
  if (!appConfig().analyticsEnabled) return false;
  if (runtime.analyticsEnabled === false) return false;
  return true;
}

export function impressionAnalyticsEnabled(): boolean {
  if (resolveAppMode() !== "normal") return false;
  return analyticsEnabled();
}

export function assertPurchasesEnabled(): void {
  if (!purchasesEnabled()) {
    throw new PurchasesDisabledError();
  }
}


export function assertUploadsEnabled(): void {
  if (!uploadsEnabled()) {
    throw new UploadsDisabledError();
  }
}

export function publicCacheSeconds(): number {
  const config = appConfig();
  const mode = resolveAppMode();
  if (mode === "lockdown") return config.lockdownCacheSeconds;
  if (mode === "defense") return config.defenseCacheSeconds;
  return config.publicCacheSeconds;
}

export function cacheControlForPublicState(): string {
  const ttl = publicCacheSeconds();
  return `public, s-maxage=${ttl}, stale-while-revalidate=${ttl * 3}, stale-if-error=${Math.max(ttl * 12, 300)}`;
}

export function expensiveRateLimits() {
  const mode = resolveAppMode();
  const tight = mode !== "normal";
  return {
    checkout: { limit: tight ? 2 : 5, windowMs: 60_000 },
    upload: { limit: tight ? 2 : 5, windowMs: 60_000 },
    admin: { limit: 10, windowMs: 60_000 },
    stats: { limit: tight ? 10 : 40, windowMs: 60_000 },
    og: { limit: tight ? 10 : 30, windowMs: 60_000 },
    login: { limit: 8, windowMs: 60_000 },
  };
}
