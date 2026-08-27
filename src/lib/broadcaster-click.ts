import { track } from "@vercel/analytics/server";
import { recordOutboundVisit } from "./analytics";

/**
 * First-party occupancy visits + Vercel custom event for the exposure metric.
 * Never throws to the caller.
 */
export async function trackBroadcasterClick(params: {
  channelNumber: number;
  brand: string;
  destination: "website" | "x";
}) {
  try {
    await recordOutboundVisit(params.channelNumber, params.destination);
  } catch {
    /* never block */
  }
  try {
    await track("broadcaster_click", {
      channel: params.channelNumber,
      brand: params.brand.slice(0, 80),
      destination: params.destination,
    });
  } catch {
    /* Vercel Analytics must never block outbound */
  }
}
