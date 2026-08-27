/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChannelWarsApp } from "./ChannelWarsApp";
import { emptyPublicState } from "@/lib/empty-state";
import { CHECKOUT_UNAVAILABLE_MESSAGE, buildDevNetwork } from "@/lib/dev-fixtures";
import { TUNE_STATIC_MS } from "@/lib/tv-static";
import { applyStandings } from "@/lib/standings";
import type { PublicBroadcaster, PublicState } from "@/lib/types";

function renderApp(initialChannel = 1) {
  return render(
    <ChannelWarsApp initialState={emptyPublicState()} initialChannel={initialChannel} />,
  );
}

function occupyChannel(state: PublicState, number: number): PublicState {
  const donor = state.channels.find((channel) => channel.number === 42);
  if (!donor?.owner) return state;
  return {
    ...state,
    channels: state.channels.map((channel) =>
      channel.number === number
        ? {
            ...channel,
            owner: donor.owner,
            original: donor.original,
            currentValueCents: donor.currentValueCents,
            nextCapturePriceCents: donor.nextCapturePriceCents,
            captureCount: donor.captureCount,
          }
        : channel,
    ),
  };
}

function stubMatchMedia(reducedMotion: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: reducedMotion && String(query).includes("prefers-reduced-motion"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

describe("Channel Wars interactions", () => {
  beforeEach(() => {
    stubMatchMedia(true);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json: async () => ({}) }));
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    HTMLMediaElement.prototype.pause = vi.fn();
    window.history.pushState({}, "", "/");
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("selects CH42 and updates the CRT identity", async () => {
    const user = userEvent.setup();
    renderApp(1);
    await user.click(screen.getByTestId("dial-42"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 42");
    expect(screen.getByTestId("crt-identity").textContent).toContain("THE ANSWER");
    expect(screen.getByTestId("dial-42").textContent).toContain("THE ANSWER");
    expect(screen.getByTestId("claim-cta").textContent).toContain("CLAIM THIS CHANNEL");
    expect(screen.getByTestId("claim-cta").textContent).toContain("$5");
  });

  it("CH+ increments and wraps 69 to 1", async () => {
    const user = userEvent.setup();
    renderApp(1);
    await user.click(screen.getByTestId("tune-next"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 2");
    cleanup();
    renderApp(69);
    await user.click(screen.getByTestId("tune-next"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 1");
  });

  it("CH- decrements and wraps 1 to 69", async () => {
    const user = userEvent.setup();
    renderApp(2);
    await user.click(screen.getByTestId("tune-prev"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 1");
    cleanup();
    renderApp(1);
    await user.click(screen.getByTestId("tune-prev"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 69");
  });

  it("opens the claim sheet for the tuned channel", async () => {
    const user = userEvent.setup();
    renderApp(69);
    expect(screen.getByTestId("crt-identity").textContent).toContain("NICE");
    await user.click(screen.getByTestId("claim-cta"));
    expect(screen.getByTestId("claim-sheet")).toBeTruthy();
    expect(screen.getByTestId("claim-title").textContent).toContain("CLAIM CH69");
    expect(screen.getByTestId("claim-price").textContent).toContain("$5");
    expect(screen.getByTestId("claim-submit").textContent).toContain(CHECKOUT_UNAVAILABLE_MESSAGE);
  });

  it("keeps static off until the viewer enables sound", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderApp(1);
    const toggle = screen.getByTestId("sound-toggle");
    expect(toggle.textContent).toContain("SOUND OFF");
    expect(toggle.className).not.toMatch(/hidden|sr-only|opacity-0|invisible/);
    expect(toggle.compareDocumentPosition(screen.getByRole("link", { name: /share on x/i }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    await user.click(screen.getByTestId("dial-2"));
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("plays looping static on unclaimed CH1 when sound is on", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderApp(1);
    const audio = screen.getByTestId("tv-static-audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("/sounds/tv-static.mp3");
    expect(audio.loop).toBe(true);
    await user.click(screen.getByTestId("sound-toggle"));
    expect(screen.getByTestId("sound-toggle").textContent).toContain("SOUND ON");
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it("stops static after the tune burst on claimed CH42", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={1} />);
    await user.click(screen.getByTestId("sound-toggle"));
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByTestId("dial-42"));
    await waitFor(() => {
      expect(screen.getByTestId("crt-advertiser").textContent).toContain("SPARROWLAUNCH");
    });
    await waitFor(
      () => {
        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
      },
      { timeout: TUNE_STATIC_MS + 200 },
    );
  });

  it("plays only a brief burst when tuning claimed CH42 to claimed CH43", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const showcase = occupyChannel(buildDevNetwork(emptyPublicState(), "default"), 43);
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    await user.click(screen.getByTestId("sound-toggle"));
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByTestId("dial-43"));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await waitFor(
      () => {
        expect(screen.getByTestId("crt-advertiser").textContent).toContain("SPARROWLAUNCH");
        expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
      },
      { timeout: TUNE_STATIC_MS + 200 },
    );
  });

  it("keeps static going after tuning from a claimed channel to an unclaimed one", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    await user.click(screen.getByTestId("sound-toggle"));
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    await user.click(screen.getByTestId("dial-1"));
    await waitFor(
      () => {
        expect(screen.getByTestId("crt-identity").textContent).toContain("THE ORIGINAL");
        expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
      },
      { timeout: TUNE_STATIC_MS + 200 },
    );
  });

  it("stops all static immediately when muted", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderApp(1);
    await user.click(screen.getByTestId("sound-toggle"));
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByTestId("sound-toggle"));
    expect(screen.getByTestId("sound-toggle").textContent).toContain("SOUND OFF");
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("loads CH42 from a deep link", () => {
    renderApp(42);
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 42");
    expect(screen.getByTestId("crt-identity").textContent).toContain("THE ANSWER");
  });

  it("keeps / as the pathname when rendering a live landing channel", async () => {
    window.history.pushState({}, "", "/");
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    const landing = showcase.channels.find((channel) => channel.owner)?.number ?? 42;
    render(<ChannelWarsApp initialState={showcase} initialChannel={landing} />);
    expect(window.location.pathname).toBe("/");
    expect(screen.getByTestId("crt-channel").textContent).toContain(`CH ${landing}`);
    await waitFor(() => {
      expect(window.location.pathname).toBe("/");
    });
  });

  it("rewrites to /channel/N only after the viewer tunes", async () => {
    const user = userEvent.setup();
    window.history.pushState({}, "", "/");
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    expect(window.location.pathname).toBe("/");
    await user.click(screen.getByTestId("dial-1"));
    expect(window.location.pathname).toBe("/channel/1");
  });

  it("shows occupied CRT ads and network leader on the TV badge", () => {
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("SPARROWLAUNCH");
    expect(screen.getByTestId("crt-tagline").textContent).toMatch(/Salesforce/i);
    expect(screen.getByTestId("crt-website").textContent).toContain("sparrowlaunch.com");
    expect(screen.getByTestId("crt-x").textContent).toContain("SparrowLaunch");
    expect(screen.getByTestId("crt-on-air").textContent).toContain("ON AIR");
    expect(screen.getByTestId("crt-logo")).toBeTruthy();
    expect(screen.getByTestId("crt-value").textContent).toContain("$25");
    expect(screen.getByTestId("claim-cta").textContent).toContain("DECLARE WAR");
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("COACHFRAME");
    expect(screen.getByTestId("tv-badge-title").textContent).toContain("NETWORK LEADER");
    expect(screen.getByTestId("tv-badge-meta").textContent).toContain("CONTROLS 4 / 69");
    expect(screen.getByTestId("original-broadcaster").textContent).toContain("SPARROWLAUNCH");
    expect(screen.getByTestId("visits-sent").textContent).toBe("VISITS SENT · 0");
    expect(screen.getByTestId("leaderboard-leader").textContent).toMatch(/NETWORK LEADER/);
    expect(screen.getByRole("link", { name: /share on x/i }).getAttribute("href")).not.toMatch(
      /\/go\/|\/x\/\d/,
    );
  });

  it("keeps default TV branding when nobody qualifies as leader", () => {
    renderApp(1);
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("CHANNEL WARS");
    expect(screen.getByTestId("tv-badge-meta").textContent).toContain("CW-69");
    expect(screen.queryByTestId("tv-badge-title")).toBeNull();
    expect(screen.getByTestId("crt-identity").textContent).toContain("THE ORIGINAL");
    expect(screen.getByTestId("activity-empty").textContent).toContain("THE AIRWAVES ARE QUIET");
    expect(screen.queryByTestId("visits-sent")).toBeNull();
  });

  it("does not change the TV badge when surfing channels", async () => {
    const user = userEvent.setup();
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("COACHFRAME");
    await user.click(screen.getByTestId("dial-1"));
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 1");
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("COACHFRAME");
  });

  it("renders each channel owner independently of the network leader", async () => {
    const user = userEvent.setup();
    const coach: PublicBroadcaster = {
      id: "coach-id",
      slug: "coachframe",
      name: "CoachFrame",
      tagline: "Practice plans.",
      hasWebsite: true,
      hasX: false,
      xHandle: null,
      logoUrl: null,
      websiteHost: "coachframe.io",
    };
    const sparrow: PublicBroadcaster = {
      id: "sparrow-id",
      slug: "sparrowlaunch",
      name: "SparrowLaunch",
      tagline: "Automation.",
      hasWebsite: true,
      hasX: false,
      xHandle: null,
      logoUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      websiteHost: "sparrowlaunch.com",
    };
    const occupy = (
      channel: PublicState["channels"][number],
      owner: PublicBroadcaster,
    ) => ({
      ...channel,
      owner,
      original: { id: owner.id, slug: owner.slug, name: owner.name },
      currentValueCents: 500,
      nextCapturePriceCents: 1000,
      captureCount: 1,
      firstClaimedAt: "2026-01-01T00:00:00.000Z",
      lastCapturedAt: "2026-01-01T00:00:00.000Z",
    });
    const mixed = applyStandings({
      ...emptyPublicState(),
      channels: emptyPublicState().channels.map((channel) => {
        if (channel.number === 1) return occupy(channel, coach);
        if (channel.number === 2 || channel.number === 3) return occupy(channel, sparrow);
        return channel;
      }),
    });
    expect(mixed.leader?.broadcaster.name).toBe("SparrowLaunch");
    render(<ChannelWarsApp initialState={mixed} initialChannel={1} />);
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("CoachFrame");
    expect(screen.getByTestId("original-broadcaster").textContent).toContain("CoachFrame");
    expect(screen.getByTestId("visits-sent").textContent).toBe("VISITS SENT · 0");
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("SparrowLaunch");
    expect(screen.getByTestId("tv-badge-title").textContent).toContain("NETWORK LEADER");
    await user.click(screen.getByTestId("dial-2"));
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("SparrowLaunch");
    expect(screen.getByTestId("crt-logo")).toBeTruthy();
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("SparrowLaunch");
    await user.click(screen.getByTestId("dial-3"));
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("SparrowLaunch");
    await user.click(screen.getByTestId("dial-1"));
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("CoachFrame");
    expect(screen.getByTestId("original-broadcaster").textContent).toContain("CoachFrame");
    expect(screen.getByTestId("crt-logo-fallback").textContent).toBe("CF");
  });

  it("resets current occupancy visits after capture without transferring lifetime totals", () => {
    const coach: PublicBroadcaster = {
      id: "coach-id",
      slug: "coachframe",
      name: "CoachFrame",
      tagline: "Practice plans.",
      hasWebsite: true,
      hasX: false,
      xHandle: null,
      logoUrl: null,
      websiteHost: "coachframe.io",
    };
    const sparrow: PublicBroadcaster = {
      id: "sparrow-id",
      slug: "sparrowlaunch",
      name: "SparrowLaunch",
      tagline: "Automation.",
      hasWebsite: true,
      hasX: false,
      xHandle: null,
      logoUrl:
        "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
      websiteHost: "sparrowlaunch.com",
    };
    const captured = applyStandings(
      {
        ...emptyPublicState(),
        channels: emptyPublicState().channels.map((channel) => {
          if (channel.number === 1) {
            return {
              ...channel,
              owner: sparrow,
              original: { id: coach.id, slug: coach.slug, name: coach.name },
              visitsSent: 0,
              currentValueCents: 1000,
              nextCapturePriceCents: 1500,
              captureCount: 2,
              firstClaimedAt: "2026-01-01T00:00:00.000Z",
              lastCapturedAt: "2026-08-24T00:00:00.000Z",
            };
          }
          if (channel.number === 2 || channel.number === 3) {
            return {
              ...channel,
              owner: sparrow,
              original: { id: sparrow.id, slug: sparrow.slug, name: sparrow.name },
              visitsSent: 0,
              currentValueCents: 500,
              nextCapturePriceCents: 1000,
              captureCount: 1,
              firstClaimedAt: "2026-01-01T00:00:00.000Z",
              lastCapturedAt: "2026-01-01T00:00:00.000Z",
            };
          }
          return channel;
        }),
      },
      null,
      new Map([
        ["coach-id", 1200],
        ["sparrow-id", 1],
      ]),
    );
    expect(captured.channels.find((c) => c.number === 1)?.visitsSent).toBe(0);
    expect(captured.broadcasterRanks.find((r) => r.broadcaster.id === "sparrow-id")?.visitsSent).toBe(1);
    expect(captured.broadcasterRanks.find((r) => r.broadcaster.id === "coach-id")).toBeUndefined();
    render(<ChannelWarsApp initialState={captured} initialChannel={1} />);
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("SparrowLaunch");
    expect(screen.getByTestId("crt-logo")).toBeTruthy();
    expect(screen.getByTestId("visits-sent").textContent).toBe("VISITS SENT · 0");
    expect(screen.getByTestId("original-broadcaster").textContent).toContain("CoachFrame");
    expect(screen.getByTestId("crt-value").textContent).toContain("$10");
    expect(screen.getByTestId("leaderboard-leader").textContent).toMatch(/1 VISITS SENT/);
  });
});
