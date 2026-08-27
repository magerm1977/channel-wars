"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatPromoTickerLabel,
  livePromoItems,
  type PromoTickerItem,
} from "@/lib/promo-items";
import type { PublicChannel } from "@/lib/types";

const TONE_SESSION_KEY = "cw_ebs_tone_played";
const MUTE_SESSION_KEY = "cw_ebs_tone_muted";

type Props = {
  channels: PublicChannel[];
};

function playEbsToneOnce() {
  try {
    if (sessionStorage.getItem(MUTE_SESSION_KEY) === "1") return;
    if (sessionStorage.getItem(TONE_SESSION_KEY) === "1") return;
    sessionStorage.setItem(TONE_SESSION_KEY, "1");
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    gain.connect(ctx.destination);

    for (const [freq, start] of [
      [853, 0],
      [960, 0],
      [853, 0.55],
      [960, 0.55],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = freq;
      osc.connect(gain);
      osc.start(now + start);
      osc.stop(now + start + 0.45);
    }
    window.setTimeout(() => void ctx.close().catch(() => undefined), 1500);
  } catch {
    /* never block UI for audio */
  }
}

function CrawlTrack({ items }: { items: PromoTickerItem[] }) {
  const labels = items.map((item) => ({
    item,
    label: formatPromoTickerLabel(item),
  }));
  // Duplicate for seamless loop
  const sequence = [...labels, ...labels];
  return (
    <div className="ebs-track flex w-max gap-10 whitespace-nowrap px-4">
      {sequence.map(({ item, label }, index) => (
        <a
          key={`${item.channelNumber}-${index}`}
          href={item.href}
          target={item.href.startsWith("/go/") || item.href.startsWith("/x/") ? "_blank" : undefined}
          rel={item.href.startsWith("/go/") || item.href.startsWith("/x/") ? "noopener noreferrer" : undefined}
          className="display inline-flex items-center gap-2 text-[11px] tracking-[0.18em] text-[#1a1208] hover:underline sm:text-xs"
          data-testid="ebs-ticker-item"
        >
          <span aria-hidden className="text-[#7a1c12]">
            ◆
          </span>
          {label}
        </a>
      ))}
    </div>
  );
}

export function PromoTicker({ channels }: Props) {
  const items = useMemo(() => livePromoItems(channels), [channels]);
  const [muted, setMuted] = useState(false);
  const playedRef = useRef(false);

  useEffect(() => {
    try {
      setMuted(sessionStorage.getItem(MUTE_SESSION_KEY) === "1");
    } catch {
      /* private mode */
    }
  }, []);

  useEffect(() => {
    if (items.length === 0 || playedRef.current || muted) return;
    playedRef.current = true;
    playEbsToneOnce();
  }, [items.length, muted]);

  if (items.length === 0) return null;

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    try {
      sessionStorage.setItem(MUTE_SESSION_KEY, next ? "1" : "0");
      if (!next) sessionStorage.removeItem(TONE_SESSION_KEY);
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      data-testid="ebs-ticker"
      className="relative z-30 border-b-2 border-[#7a1c12] bg-[#e8a317] text-[#1a1208]"
      role="region"
      aria-label="Live channel promo crawl"
    >
      <div className="flex items-stretch">
        <div className="display flex shrink-0 items-center bg-[#7a1c12] px-2 text-[10px] tracking-[0.2em] text-[#f6e7a8] sm:px-3 sm:text-[11px]">
          LIVE
        </div>
        <div className="ebs-viewport min-w-0 flex-1 overflow-hidden py-1.5">
          <CrawlTrack items={items} />
        </div>
        <button
          type="button"
          data-testid="ebs-tone-toggle"
          aria-pressed={muted}
          aria-label={muted ? "Unmute promo alert tone" : "Mute promo alert tone"}
          onClick={toggleMute}
          className="display shrink-0 border-l border-[#7a1c12]/40 px-2 text-[9px] tracking-widest text-[#3a2a10] hover:bg-[#f0b83a] sm:px-3 sm:text-[10px]"
        >
          {muted ? "TONE OFF" : "TONE"}
        </button>
      </div>
    </div>
  );
}
