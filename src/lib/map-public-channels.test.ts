import { describe, expect, it } from "vitest";
import { shouldReuseBroadcaster } from "./checkout-broadcaster";
import { mapPublicChannels } from "./map-public-channels";
import type { PublicBroadcaster } from "./types";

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
  hasX: true,
  xHandle: "SparrowLaunch",
  logoUrl: null,
  websiteHost: "sparrowlaunch.com",
};

function row(
  number: number,
  ownerId: string | null,
  originalId: string | null = ownerId,
) {
  return {
    number,
    identity: "X",
    owner_broadcaster_id: ownerId,
    original_broadcaster_id: originalId,
    current_value_cents: ownerId ? 500 : 0,
    next_capture_price_cents: ownerId ? 1000 : 500,
    capture_count: ownerId ? 1 : 0,
    first_claimed_at: ownerId ? "2026-01-01T00:00:00.000Z" : null,
    last_captured_at: ownerId ? "2026-01-01T00:00:00.000Z" : null,
    frozen: false,
  };
}

describe("checkout broadcaster identity", () => {
  it("reuses a broadcaster only when the brand name matches", () => {
    expect(shouldReuseBroadcaster("CoachFrame", "coachframe")).toBe(true);
    expect(shouldReuseBroadcaster("CoachFrame", "SparrowLaunch")).toBe(false);
  });
});

describe("public channel owner mapping", () => {
  const broadcasters = new Map<string, PublicBroadcaster>([
    [coach.id, coach],
    [sparrow.id, sparrow],
  ]);

  it("resolves each channel owner from owner_broadcaster_id independently", () => {
    const channels = mapPublicChannels(
      [row(1, coach.id), row(2, coach.id), row(3, sparrow.id)],
      broadcasters,
    );
    expect(channels[0]?.owner?.name).toBe("CoachFrame");
    expect(channels[1]?.owner?.name).toBe("CoachFrame");
    expect(channels[2]?.owner?.name).toBe("SparrowLaunch");
    expect(channels[0]?.owner).not.toBe(channels[2]?.owner);
  });

  it("does not assign a newly created broadcaster to unrelated channels", () => {
    const before = mapPublicChannels(
      [row(1, coach.id), row(2, coach.id), row(3, null)],
      broadcasters,
    );
    const after = mapPublicChannels(
      [row(1, coach.id), row(2, coach.id), row(3, sparrow.id)],
      broadcasters,
    );
    expect(after[0]?.owner?.id).toBe(before[0]?.owner?.id);
    expect(after[1]?.owner?.id).toBe(before[1]?.owner?.id);
    expect(after[2]?.owner?.name).toBe("SparrowLaunch");
  });

  it("keeps Original Broadcaster per channel when another channel is captured", () => {
    const afterCapture = mapPublicChannels(
      [
        row(1, coach.id, coach.id),
        row(2, sparrow.id, coach.id),
        row(3, sparrow.id, sparrow.id),
      ],
      broadcasters,
    );
    expect(afterCapture[0]?.original?.name).toBe("CoachFrame");
    expect(afterCapture[1]?.original?.name).toBe("CoachFrame");
    expect(afterCapture[1]?.owner?.name).toBe("SparrowLaunch");
    expect(afterCapture[2]?.original?.name).toBe("SparrowLaunch");
  });

  it("serialized public channels keep independent owners when a leader exists", () => {
    const channels = mapPublicChannels(
      [row(1, coach.id), row(2, coach.id), row(3, sparrow.id)],
      broadcasters,
    );
    const leader = sparrow;
    expect(JSON.parse(JSON.stringify(channels))[0].owner.name).toBe("CoachFrame");
    expect(JSON.parse(JSON.stringify(channels))[2].owner.name).toBe("SparrowLaunch");
    expect(leader.name).toBe("SparrowLaunch");
    expect(channels.find((c) => c.number === 1)?.owner?.name).not.toBe(leader.name);
  });
});
