/** @vitest-environment jsdom */

import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NetworkActivity } from "./NetworkActivity";
import type { PublicActivityEvent } from "@/lib/network-activity";

const event: PublicActivityEvent = {
  spectatorKey: "3-original_claim-2026-08-24T22:00:00.000Z",
  type: "original_claim",
  channelNumber: 3,
  broadcasterName: "SparrowLaunch",
  amountCents: 500,
  createdAt: "2026-08-24T22:00:00.000Z",
};

describe("NetworkActivity relative time", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("server HTML uses the generatedAt snapshot, not Date.now()", () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-08-25T08:00:00.000Z"));
    const html = renderToString(
      <NetworkActivity generatedAt="2026-08-24T22:02:00.000Z" events={[event]} />,
    );
    expect(html).toContain("2m ago");
    expect(html).not.toContain("10h ago");
  });

  it("refreshes relative time from the wall clock after mount", async () => {
    vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-08-25T08:00:00.000Z"));
    render(
      <NetworkActivity generatedAt="2026-08-24T22:02:00.000Z" events={[event]} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("activity-row").textContent).toBe(
        "SparrowLaunch claimed CH3 · $5 · 10h ago",
      );
    });
  });
});
