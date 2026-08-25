import { describe, expect, it } from "vitest";
import { formatRelativeTime, parseStableTimestampMs } from "./relative-time";
import {
  formatPublicActivityLine,
  mapPublicActivity,
} from "./network-activity";
import {
  currentOccupancyVisitsByChannel,
  formatCrtVisitsSent,
  formatVisitsSent,
  lifetimeVisitsByBroadcaster,
  transferChannelOccupancy,
  visitsSentTotal,
} from "./visits-sent";
import { determineNetworkLeader } from "./ranking";

describe("visits sent", () => {
  it("sums website and x outbound counts", () => {
    expect(visitsSentTotal(12, 3)).toBe(15);
    expect(formatVisitsSent(0)).toBe("0 VISITS SENT");
    expect(formatVisitsSent(127)).toBe("127 VISITS SENT");
    expect(formatCrtVisitsSent(0)).toBe("VISITS SENT · 0");
    expect(formatCrtVisitsSent(1)).toBe("VISITS SENT · 1");
  });

  it("does not give a new owner the previous occupant's visits", () => {
    const before: Parameters<typeof transferChannelOccupancy>[0] = [
      {
        channelNumber: 1,
        broadcasterId: "coach",
        occupancyEndedAt: null,
        outboundClicks: 1200,
        xClicks: 0,
      },
      {
        channelNumber: 3,
        broadcasterId: "sparrow",
        occupancyEndedAt: null,
        outboundClicks: 40,
        xClicks: 0,
      },
    ];
    expect(currentOccupancyVisitsByChannel(before).get(1)).toBe(1200);
    expect(lifetimeVisitsByBroadcaster(before).get("coach")).toBe(1200);

    const afterCapture = transferChannelOccupancy(before, 1, "sparrow");
    expect(currentOccupancyVisitsByChannel(afterCapture).get(1)).toBe(0);
    expect(lifetimeVisitsByBroadcaster(afterCapture).get("coach")).toBe(1200);
    expect(lifetimeVisitsByBroadcaster(afterCapture).get("sparrow")).toBe(40);

    const afterSparrowVisit = afterCapture.map((row) =>
      row.channelNumber === 1 && !row.occupancyEndedAt && row.broadcasterId === "sparrow"
        ? { ...row, outboundClicks: 1 }
        : row,
    );
    expect(currentOccupancyVisitsByChannel(afterSparrowVisit).get(1)).toBe(1);
    expect(lifetimeVisitsByBroadcaster(afterSparrowVisit).get("sparrow")).toBe(41);
    expect(lifetimeVisitsByBroadcaster(afterSparrowVisit).get("coach")).toBe(1200);
  });

  it("does not affect Network Leader calculation", () => {
    const { leader } = determineNetworkLeader([
      { ownerId: "coach", valueCents: 500, lastCapturedAt: "2026-01-01T00:00:00Z" },
      { ownerId: "coach", valueCents: 500, lastCapturedAt: "2026-01-02T00:00:00Z" },
      { ownerId: "sparrow", valueCents: 50000, lastCapturedAt: "2026-01-03T00:00:00Z" },
    ]);
    expect(leader?.broadcasterId).toBe("coach");
    expect(leader?.channelsControlled).toBe(2);
  });
});

describe("live from the network", () => {
  it("formats claim and capture copy from sanitized event rows", () => {
    const names = new Map([
      ["b-sparrow", "SparrowLaunch"],
      ["b-coach", "CoachFrame"],
    ]);
    const events = mapPublicActivity(
      [
        {
          id: "uuid-secret",
          event_type: "original_claim",
          channel_number: 3,
          broadcaster_id: "b-sparrow",
          amount_cents: 500,
          created_at: "2026-08-24T22:00:00.000Z",
          stripe_payment_intent_id: "pi_secret",
        },
        {
          event_type: "capture",
          channel_number: 1,
          broadcaster_id: "b-coach",
          amount_cents: 1000,
          created_at: "2026-08-24T21:00:00.000Z",
        },
        {
          event_type: "refund_conflict",
          channel_number: 2,
          broadcaster_id: "b-coach",
          amount_cents: 500,
          created_at: "2026-08-24T20:00:00.000Z",
        },
      ],
      names,
    );
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toMatch(/uuid-secret|pi_secret|b-sparrow/);
    const now = Date.parse("2026-08-24T22:02:00.000Z");
    expect(formatPublicActivityLine(events[0]!, now)).toBe(
      "SparrowLaunch claimed CH3 · $5 · 2m ago",
    );
    expect(formatPublicActivityLine(events[1]!, now)).toBe(
      "CoachFrame captured CH1 · $10 · 1h ago",
    );
  });

  it("uses compact relative timestamps", () => {
    const now = Date.parse("2026-08-24T12:00:00.000Z");
    expect(formatRelativeTime("2026-08-24T11:42:00.000Z", now)).toBe("18m ago");
    expect(formatRelativeTime("2026-08-24T09:00:00.000Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-08-23T12:00:00.000Z", now)).toBe("1d ago");
  });

  it("parses naive timestamps as UTC so server and client agree", () => {
    expect(parseStableTimestampMs("2026-08-24T12:00:00")).toBe(
      Date.parse("2026-08-24T12:00:00.000Z"),
    );
    expect(parseStableTimestampMs("2026-08-24 12:00:00")).toBe(
      Date.parse("2026-08-24T12:00:00.000Z"),
    );
    const now = Date.parse("2026-08-24T12:00:00.000Z");
    expect(formatRelativeTime("2026-08-24T11:42:00", now)).toBe("18m ago");
  });
});
