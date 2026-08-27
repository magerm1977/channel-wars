import type { PublicChannel } from "./types";

export type PromoTickerItem = {
  channelNumber: number;
  identity: string;
  brand: string;
  tagline: string | null;
  host: string | null;
  href: string;
  visitsSent: number;
};

/** Claimed / on-air channels for the EBS crawl and Channel Guide. */
export function livePromoItems(channels: PublicChannel[]): PromoTickerItem[] {
  return channels
    .filter((channel) => channel.owner && !channel.frozen)
    .map((channel) => {
      const owner = channel.owner!;
      let href = `/channel/${channel.number}`;
      if (owner.hasWebsite) href = `/go/${channel.number}`;
      else if (owner.hasX) href = `/x/${channel.number}`;
      return {
        channelNumber: channel.number,
        identity: channel.identity,
        brand: owner.name,
        tagline: owner.tagline,
        host: owner.websiteHost,
        href,
        visitsSent: channel.visitsSent,
      };
    })
    .sort((a, b) => a.channelNumber - b.channelNumber);
}

export function formatPromoTickerLabel(item: PromoTickerItem): string {
  const dest = item.host ? item.host.replace(/^www\./i, "") : item.brand;
  return `CH${item.channelNumber}: ${item.identity} — ${dest}`;
}
