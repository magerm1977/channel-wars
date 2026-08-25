import { describe, expect, it } from "vitest";
import { shouldPlayStatic } from "./tv-static";

describe("TV static playback rules", () => {
  const base = {
    soundEnabled: true,
    reducedMotion: false,
    visible: true,
    tuning: false,
    claimed: false,
  };

  it("is silent by default when sound is off", () => {
    expect(shouldPlayStatic({ ...base, soundEnabled: false })).toBe(false);
  });

  it("plays looping static on an unclaimed channel when sound is on", () => {
    expect(shouldPlayStatic(base)).toBe(true);
  });

  it("does not play continuous static on a claimed channel", () => {
    expect(shouldPlayStatic({ ...base, claimed: true })).toBe(false);
  });

  it("plays a short burst while tuning even onto a claimed channel", () => {
    expect(shouldPlayStatic({ ...base, claimed: true, tuning: true })).toBe(true);
  });

  it("respects reduced motion and hidden tabs", () => {
    expect(shouldPlayStatic({ ...base, reducedMotion: true })).toBe(false);
    expect(shouldPlayStatic({ ...base, visible: false })).toBe(false);
  });
});
