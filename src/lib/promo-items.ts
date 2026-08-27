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

/** Narrow crawl label — channel + destination only. */
export function formatPromoTickerLabelCompact(item: PromoTickerItem): string {
  const dest = item.host ? item.host.replace(/^www\./i, "") : item.brand;
  return `CH${item.channelNumber} · ${dest}`;
}

/**
 * How many times to tile the live list inside one marquee half so a single
 * entry (or sparse set) doesn't leave a huge empty gap before the loop.
 */
export function promoMarqueeTiles(itemCount: number, minSlots = 6): number {
  if (itemCount <= 0) return 0;
  return Math.max(1, Math.ceil(minSlots / itemCount));
}

/** Tile items for one seamless marquee segment (call twice for the loop). */
export function tilePromoItems<T>(items: T[], tiles: number): T[] {
  if (items.length === 0 || tiles <= 0) return [];
  const out: T[] = [];
  for (let i = 0; i < tiles; i += 1) {
    out.push(...items);
  }
  return out;
}
