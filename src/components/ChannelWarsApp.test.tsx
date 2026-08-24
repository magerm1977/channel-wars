/** @vitest-environment jsdom */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ChannelWarsApp } from "./ChannelWarsApp";
import { emptyPublicState } from "@/lib/empty-state";
import { CHECKOUT_UNAVAILABLE_MESSAGE, buildDevNetwork } from "@/lib/dev-fixtures";

function renderApp(initialChannel = 1) {
  return render(
    <ChannelWarsApp initialState={emptyPublicState()} initialChannel={initialChannel} />,
  );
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

  it("plays TV static on unclaimed channels after a tune", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    renderApp(1);
    const audio = screen.getByTestId("tv-static-audio") as HTMLAudioElement;
    expect(audio.getAttribute("src")).toBe("/sounds/tv-static.mp3");
    expect(audio.loop).toBe(true);
    await user.click(screen.getByTestId("dial-2"));
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  });

  it("stops TV static on a claimed channel", async () => {
    stubMatchMedia(false);
    const user = userEvent.setup();
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={1} />);
    await user.click(screen.getByTestId("dial-1"));
    vi.mocked(HTMLMediaElement.prototype.play).mockClear();
    vi.mocked(HTMLMediaElement.prototype.pause).mockClear();
    await user.click(screen.getByTestId("dial-42"));
    await waitFor(() => {
      expect(screen.getByTestId("crt-advertiser").textContent).toContain("SPARROWLAUNCH");
    });
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it("loads CH42 from a deep link", () => {
    renderApp(42);
    expect(screen.getByTestId("crt-channel").textContent).toContain("CH 42");
    expect(screen.getByTestId("crt-identity").textContent).toContain("THE ANSWER");
  });

  it("shows occupied CRT ads and network leader on the TV badge", () => {
    const showcase = buildDevNetwork(emptyPublicState(), "default");
    render(<ChannelWarsApp initialState={showcase} initialChannel={42} />);
    expect(screen.getByTestId("crt-advertiser").textContent).toContain("SPARROWLAUNCH");
    expect(screen.getByTestId("crt-tagline").textContent).toMatch(/Salesforce/i);
    expect(screen.getByTestId("crt-website").textContent).toContain("sparrowlaunch.com");
    expect(screen.getByTestId("crt-x").textContent).toContain("SparrowLaunch");
    expect(screen.getByTestId("crt-on-air").textContent).toContain("ON AIR");
    expect(screen.getByTestId("crt-value").textContent).toContain("$25");
    expect(screen.getByTestId("claim-cta").textContent).toContain("DECLARE WAR");
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("COACHFRAME");
    expect(screen.getByTestId("tv-badge-meta").textContent).toContain("4/69");
    expect(screen.getByTestId("original-broadcaster").textContent).toContain("SPARROWLAUNCH");
  });

  it("keeps default TV branding when nobody qualifies as leader", () => {
    renderApp(1);
    expect(screen.getByTestId("tv-badge-name").textContent).toContain("CHANNEL WARS");
    expect(screen.getByTestId("tv-badge-meta").textContent).toContain("CW-69");
    expect(screen.getByTestId("crt-identity").textContent).toContain("THE ORIGINAL");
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
});
