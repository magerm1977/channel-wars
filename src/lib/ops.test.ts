import { afterEach, describe, expect, it } from "vitest";
import {
  PURCHASES_PAUSED_MESSAGE,
  PurchasesDisabledError,
  assertPurchasesEnabled,
  cacheControlForPublicState,
  expensiveRateLimits,
  publicCacheSeconds,
  resetRuntimeOps,
  resolveAppMode,
  setRuntimeOps,
} from "./ops";

afterEach(() => {
  delete process.env.APP_MODE;
  delete process.env.PURCHASES_ENABLED;
  delete process.env.PUBLIC_CACHE_SECONDS;
  delete process.env.DEFENSE_CACHE_SECONDS;
  delete process.env.LOCKDOWN_CACHE_SECONDS;
  resetRuntimeOps();
});

describe("ops kill switches", () => {
  it("assertPurchasesEnabled is the single checkout gate", () => {
    process.env.PURCHASES_ENABLED = "false";
    expect(() => assertPurchasesEnabled()).toThrow(PurchasesDisabledError);
    try {
      assertPurchasesEnabled();
    } catch (error) {
      expect((error as Error).message).toBe(PURCHASES_PAUSED_MESSAGE);
    }
  });

  it("lockdown from env cannot be weakened by runtime normal", () => {
    process.env.APP_MODE = "lockdown";
    setRuntimeOps({ mode: "normal", purchasesEnabled: true });
    expect(resolveAppMode()).toBe("lockdown");
    expect(() => assertPurchasesEnabled()).toThrow(PurchasesDisabledError);
  });

  it("defense lengthens public cache", () => {
    process.env.PUBLIC_CACHE_SECONDS = "10";
    process.env.DEFENSE_CACHE_SECONDS = "60";
    setRuntimeOps({ mode: "defense" });
    expect(publicCacheSeconds()).toBe(60);
    expect(cacheControlForPublicState()).toContain("s-maxage=60");
    expect(expensiveRateLimits().checkout.limit).toBeLessThan(5);
  });
});
