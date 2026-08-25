import { describe, expect, it } from "vitest";
import { STRIPE_PLACEMENT_TAX_CODE } from "./stripe";

describe("Stripe placement tax code", () => {
  it("uses the Managed Payments-eligible electronically supplied services tax code", () => {
    expect(STRIPE_PLACEMENT_TAX_CODE).toBe("txcd_10000000");
  });
});
