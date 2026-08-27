"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { PromoTicker } from "./PromoTicker";
import { SiteNav } from "./SiteNav";
import { CHANNEL_COUNT } from "@/lib/channel-identities";
import { livePromoItems } from "@/lib/promo-items";
import { formatVisitsSent } from "@/lib/visits-sent";
import type { PublicState } from "@/lib/types";

type Props = {
  initialState: PublicState;
};

const DARK_CHIP_LIMIT = 8;

export function ChannelGuide({ initialState }: Props) {
  const [state, setState] = useState(initialState);

  useEffect(() => {
    const id = window.setInterval(async () => {
      const response = await fetch("/api/public-state");
      if (!response.ok) return;
      setState((await response.json()) as PublicState);
    }, 10000);
    return () => window.clearInterval(id);
  }, []);

  const live = useMemo(() => {
    const items = livePromoItems(state.channels);
    return [...items].sort((a, b) => {
      if (b.visitsSent !== a.visitsSent) return b.visitsSent - a.visitsSent;
      return a.channelNumber - b.channelNumber;
    });
  }, [state.channels]);

  const darkChannels = useMemo(
    () => state.channels.filter((channel) => !channel.owner || channel.frozen),
    [state.channels],
  );
  const liveCount = live.length;
  const darkCount = CHANNEL_COUNT - liveCount;
  const darkChips = darkChannels.slice(0, DARK_CHIP_LIMIT);
  const darkMore = Math.max(0, darkCount - darkChips.length);

  return (
    <div className="pb-16">
      <PromoTicker channels={state.channels} />
      <header className="px-4 pb-4 pt-8 text-center">
        <p className="display text-xs tracking-[0.5em] text-amber-500">WHAT&apos;S ON THE AIR</p>
        <h1 className="display mt-2 text-3xl text-amber-300 sm:text-5xl">CHANNEL GUIDE</h1>
        <p className="mt-3 text-sm text-[#c8bfb0]">
          Every live broadcaster in one list. Dial stays the main experience.
        </p>
        <SiteNav active="guide" />
        <p
          data-testid="guide-inventory"
          className="display mt-5 text-xs tracking-[0.25em] text-[#5dff7a]"
        >
          {liveCount} LIVE · {darkCount} DARK · {CHANNEL_COUNT} TOTAL
        </p>
      </header>

      <section className="mx-auto mt-6 max-w-2xl px-4">
        {live.length === 0 ? (
          <div className="text-center">
            <p className="text-sm text-[#8a8173]">No channels on the air yet.</p>
            <Link
              href="/"
              className="display mt-4 inline-block text-sm text-amber-300 underline-offset-4 hover:underline"
            >
              CLAIM ONE FROM THE DIAL
            </Link>
          </div>
        ) : (
          <ol className="space-y-3" data-testid="channel-guide-list">
            {live.map((item) => (
              <li
                key={item.channelNumber}
                data-testid={`guide-row-${item.channelNumber}`}
                className="border border-[#2a241c] bg-[#12100e] px-4 py-3"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <Link
                    href={`/channel/${item.channelNumber}`}
                    className="display text-sm text-amber-300 hover:underline"
                  >
                    CH{item.channelNumber}
                  </Link>
                  <span className="text-[11px] tracking-wide text-[#6b6458]">
                    {formatVisitsSent(item.visitsSent)}
                  </span>
                </div>
                <p className="mt-1 text-base text-[#e8e0d0]">{item.brand}</p>
                <p className="text-xs tracking-[0.15em] text-[#5dff7a]">{item.identity}</p>
                {item.tagline ? (
                  <p className="mt-1 text-sm text-[#c8bfb0]">{item.tagline}</p>
                ) : null}
                <div className="mt-2 flex flex-wrap gap-3 text-xs">
                  <Link
                    href={`/channel/${item.channelNumber}`}
                    className="text-[#8a8173] underline-offset-4 hover:text-amber-200 hover:underline"
                  >
                    Tune in
                  </Link>
                  {item.href.startsWith("/go/") || item.href.startsWith("/x/") ? (
                    <a
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-amber-300 underline-offset-4 hover:underline"
                    >
                      {item.host ? `Visit ${item.host.replace(/^www\./i, "")}` : "Visit"}
                    </a>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
        )}

        {darkCount > 0 ? (
          <div className="mt-8 border-t border-[#2a241c] pt-6">
            <p className="text-center text-sm text-[#8a8173]">
              {darkCount} frequencies still dark. Claim one from the dial.
            </p>
            {darkChips.length > 0 ? (
              <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {darkChips.map((channel) => (
                  <li key={channel.number}>
                    <Link
                      href={`/channel/${channel.number}`}
                      className="display inline-block border border-[#2a241c] bg-[#0c0a08] px-2 py-1 text-[10px] tracking-[0.15em] text-[#6b6458] hover:border-amber-500/40 hover:text-amber-200"
                    >
                      CH{channel.number} · {channel.identity}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
            {darkMore > 0 ? (
              <p className="mt-3 text-center text-[11px] tracking-wide text-[#5a5348]">
                +{darkMore} more on the dial
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
