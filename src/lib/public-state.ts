import { determineNetworkLeader, rankChannelsByValue } from "./ranking";
import { CHANNEL_COUNT } from "./channel-identities";
import { emptyPublicState } from "./empty-state";
import { applyDevShowcase, demoPurchasesEnabled } from "./dev-fixtures";
import { stripeConfigured, isDemoMode } from "./config";
import { isControlledLogoUrl } from "./logo-ingest";
import { hostFromUrl } from "./urls";
import { getServiceClient } from "./supabase/admin";
import {
  purchasesEnabled,
  resolveAppMode,
  setRuntimeOps,
  type AppMode,
} from "./ops";
import {
  freshPublicState,
  peekPublicState,
  rememberPublicState,
} from "./public-cache";
import { mapPublicChannels } from "./map-public-channels";
import { mapPublicActivity } from "./network-activity";
import {
  currentOccupancyVisitsByChannel,
  lifetimeVisitsByBroadcaster,
  type OccupancyVisitRow,
} from "./visits-sent";
import type {
  AppFlags,
  PublicBroadcaster,
  PublicState,
} from "./types";

type BroadcasterRow = {
  id: string;
  slug: string;
  name: string;
  tagline: string | null;
  website_url: string | null;
  x_handle: string | null;
  logo_url: string | null;
  status: string;
};

function toPublicBroadcaster(row: BroadcasterRow): PublicBroadcaster {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    hasWebsite: Boolean(row.website_url),
    hasX: Boolean(row.x_handle),
    xHandle: row.x_handle,
    logoUrl: isControlledLogoUrl(row.logo_url) ? row.logo_url : null,
    websiteHost: row.website_url ? hostFromUrl(row.website_url) : null,
  };
}

function applyOpsFlags(flags: AppFlags): AppFlags {
  const mode = resolveAppMode();
  const paused = !purchasesEnabled() || mode === "lockdown";
  return {
    purchasesPaused: flags.purchasesPaused || paused,
    claimsPaused: flags.claimsPaused || paused,
    capturesPaused: flags.capturesPaused || paused,
    readOnly: flags.readOnly || mode === "lockdown",
  };
}

function withMode(
  state: Omit<PublicState, "payments"> & { payments?: PublicState["payments"] },
  availability: PublicState["availability"] = state.availability,
): PublicState {
  return applyDevShowcase({
    ...state,
    availability,
    mode: resolveAppMode(),
    flags: applyOpsFlags(state.flags),
    payments: {
      stripeConfigured: stripeConfigured(),
      demoPurchases: demoPurchasesEnabled(),
    },
  });
}

function hydrateRuntimeFromSettings(settings: Map<string, unknown>) {
  const mode = (settings.get("app_mode") as { value?: AppMode } | AppMode | undefined);
  const resolvedMode = typeof mode === "string" ? mode : mode?.value;
  setRuntimeOps({
    mode: resolvedMode === "defense" || resolvedMode === "lockdown" || resolvedMode === "normal" ? resolvedMode : undefined,
    purchasesEnabled: (settings.get("purchases_enabled") as { enabled?: boolean } | undefined)?.enabled,
    uploadsEnabled: (settings.get("uploads_enabled") as { enabled?: boolean } | undefined)?.enabled,
    analyticsEnabled: (settings.get("analytics_enabled") as { enabled?: boolean } | undefined)?.enabled,
  });
}

export async function loadPublicState(): Promise<PublicState> {
  const cached = freshPublicState();
  if (cached) return withMode(cached, cached.availability === "unavailable" ? "unavailable" : "live");

  if (isDemoMode()) {
    const demo = withMode(emptyPublicState(), "live");
    rememberPublicState(demo);
    return demo;
  }

  try {
    const supabase = getServiceClient();
    const [
      { data: channelRows, error: channelError },
      { data: broadcasterRows, error: broadcasterError },
      { data: settingRows },
      { data: eventRows },
      { data: channelIdRows },
      { data: occupancyRows, error: occupancyError },
    ] = await Promise.all([
      supabase
        .from("public_channels")
        .select(
          "number, identity, owner_broadcaster_id, original_broadcaster_id, current_value_cents, next_capture_price_cents, capture_count, first_claimed_at, last_captured_at, frozen",
        )
        .order("number"),
      supabase
        .from("public_broadcasters")
        .select("id, slug, name, tagline, website_url, x_handle, logo_url"),
      supabase.from("app_settings").select("key, value"),
      supabase
        .from("public_channel_events")
        .select("event_type, channel_number, created_at, amount_cents, broadcaster_id")
        .order("created_at", { ascending: false })
        .limit(24),
      supabase.from("channels").select("id, number"),
      supabase
        .from("channel_occupancy_stats")
        .select("channel_id, broadcaster_id, occupancy_ended_at, outbound_clicks, x_clicks"),
    ]);

    if (channelError || broadcasterError || !channelRows) {
      throw channelError ?? broadcasterError ?? new Error("public state query failed");
    }

    const broadcasters = new Map(
      (broadcasterRows ?? []).map((row) => [
        row.id,
        toPublicBroadcaster({ ...(row as BroadcasterRow), status: "active" }),
      ]),
    );

    const settings = new Map(
      (settingRows ?? []).map((row: { key: string; value: unknown }) => [row.key, row.value]),
    );
    hydrateRuntimeFromSettings(settings);

    const flags: AppFlags = {
      purchasesPaused: Boolean((settings.get("purchases_paused") as { enabled?: boolean })?.enabled),
      claimsPaused: Boolean((settings.get("claims_paused") as { enabled?: boolean })?.enabled),
      capturesPaused: Boolean((settings.get("captures_paused") as { enabled?: boolean })?.enabled),
      readOnly: Boolean((settings.get("read_only") as { enabled?: boolean })?.enabled),
    };

    const previousLeaderId =
      (settings.get("network_leader") as { broadcaster_id?: string } | null)?.broadcaster_id ??
      null;

    const idToNumber = new Map(
      (channelIdRows ?? []).map((row: { id: string; number: number }) => [String(row.id), row.number]),
    );

    let occupancyVisits: OccupancyVisitRow[] = (occupancyRows ?? [])
      .map((row: {
        channel_id: string;
        broadcaster_id: string;
        occupancy_ended_at: string | null;
        outbound_clicks: number | null;
        x_clicks: number | null;
      }) => {
        const channelNumber = idToNumber.get(String(row.channel_id));
        if (!channelNumber) return null;
        return {
          channelNumber,
          broadcasterId: String(row.broadcaster_id),
          occupancyEndedAt: row.occupancy_ended_at,
          outboundClicks: Number(row.outbound_clicks ?? 0),
          xClicks: Number(row.x_clicks ?? 0),
        };
      })
      .filter((row): row is OccupancyVisitRow => Boolean(row));

    if (occupancyError) {
      console.error("channel_occupancy_stats read failed", occupancyError);
      const { data: legacyStats } = await supabase
        .from("channel_stats")
        .select("channel_id, outbound_clicks, x_clicks");
      occupancyVisits = (legacyStats ?? [])
        .map((row: {
          channel_id: string;
          outbound_clicks: number | null;
          x_clicks: number | null;
        }) => {
          const channelNumber = idToNumber.get(String(row.channel_id));
          const channel = (channelRows as Array<{ number: number; owner_broadcaster_id: string | null }>).find(
            (item) => item.number === channelNumber,
          );
          if (!channelNumber || !channel?.owner_broadcaster_id) return null;
          return {
            channelNumber,
            broadcasterId: String(channel.owner_broadcaster_id),
            occupancyEndedAt: null,
            outboundClicks: Number(row.outbound_clicks ?? 0),
            xClicks: Number(row.x_clicks ?? 0),
          };
        })
        .filter((row): row is OccupancyVisitRow => Boolean(row));
    }

    const visitsByChannel = currentOccupancyVisitsByChannel(occupancyVisits);
    const lifetimeVisits = lifetimeVisitsByBroadcaster(occupancyVisits);

    const channels = mapPublicChannels(channelRows, broadcasters, visitsByChannel);

    const ownedSnapshots = channels
      .filter((c) => c.owner)
      .map((c) => ({
        ownerId: c.owner!.id,
        valueCents: c.currentValueCents,
        lastCapturedAt: c.lastCapturedAt,
      }));

    const { leader, ranks } = determineNetworkLeader(ownedSnapshots, previousLeaderId);
    const originalClaimed = channels.filter((c) => c.original).length;

    const channelRanks = rankChannelsByValue(
      channels.map((c) => ({
        number: c.number,
        identity: c.identity,
        valueCents: c.currentValueCents,
      })),
    )
      .slice(0, 5)
      .map((c, i) => ({
        rank: i + 1,
        number: c.number,
        identity: c.identity,
        valueCents: c.valueCents,
      }));

    const broadcasterRanks = ranks
      .slice(0, 5)
      .map((r, i) => {
        const broadcaster = broadcasters.get(r.broadcasterId);
        if (!broadcaster) return null;
        return {
          rank: i + 1,
          broadcaster,
          channelsControlled: r.channelsControlled,
          totalValueCents: r.totalValueCents,
          visitsSent: lifetimeVisits.get(r.broadcasterId) ?? 0,
        };
      })
      .filter((r): r is NonNullable<typeof r> => Boolean(r));

    const leaderPublic = leader
      ? (() => {
          const broadcaster = broadcasters.get(leader.broadcasterId);
          if (!broadcaster) return null;
          return {
            broadcaster,
            channelsControlled: leader.channelsControlled,
            totalValueCents: leader.totalValueCents,
          };
        })()
      : null;

    const state = withMode(
      {
        generatedAt: new Date().toISOString(),
        availability: "live",
        mode: resolveAppMode(),
        channels,
        originalClaimed,
        originalRemaining: CHANNEL_COUNT - originalClaimed,
        originalsComplete: originalClaimed >= CHANNEL_COUNT,
        leader: leaderPublic,
        broadcasterRanks,
        channelRanks,
        flags,
        recentEvents: mapPublicActivity(
          (eventRows ?? []) as Record<string, unknown>[],
          new Map((broadcasterRows ?? []).map((row) => [String(row.id), String(row.name)])),
          8,
        ),
      },
      "live",
    );
    rememberPublicState(state);
    return state;
  } catch (error) {
    console.error(error);
    const stale = peekPublicState();
    if (stale && stale.availability !== "unavailable") {
      return withMode(stale, "degraded");
    }
    const unavailable = withMode(emptyPublicState(), "unavailable");
    unavailable.flags = applyOpsFlags({
      purchasesPaused: true,
      claimsPaused: true,
      capturesPaused: true,
      readOnly: true,
    });
    return unavailable;
  }
}
