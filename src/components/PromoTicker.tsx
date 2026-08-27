"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  formatPromoTickerLabel,
  formatPromoTickerLabelCompact,
  livePromoItems,
  promoMarqueeTiles,
  tilePromoItems,
  type PromoTickerItem,
} from "@/lib/promo-items";
import type { PublicChannel } from "@/lib/types";

const TONE_SESSION_KEY = "cw_ebs_tone_played";
const MUTE_SESSION_KEY = "cw_ebs_tone_muted";
/** Keep crawl speed roughly constant as content width changes. */
const CRAWL_PX_PER_SEC = 42;

type Props = {
  channels: PublicChannel[];
};

function playEbsToneOnce() {
  try {
    if (sessionStorage.getItem(MUTE_SESSION_KEY) === "1") return;
    if (sessionStorage.getItem(TONE_SESSION_KEY) === "1") return;
    sessionStorage.setItem(TONE_SESSION_KEY, "1");
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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

function PromoLink({
  item,
  decorative,
}: {
  item: PromoTickerItem;
  decorative?: boolean;
}) {
  const external = item.href.startsWith("/go/") || item.href.startsWith("/x/");
  const full = formatPromoTickerLabel(item);
  const compact = formatPromoTickerLabelCompact(item);
  return (
    <a
      href={item.href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      tabIndex={decorative ? -1 : undefined}
      aria-hidden={decorative || undefined}
      className="display inline-flex shrink-0 items-center gap-2 text-[11px] tracking-[0.18em] text-[#1a1208] hover:underline sm:text-xs"
      data-testid={decorative ? undefined : "ebs-ticker-item"}
    >
      <span aria-hidden className="text-[#7a1c12]">
        ◆
      </span>
      <span className="sm:hidden">{compact}</span>
      <span className="hidden sm:inline">{full}</span>
    </a>
  );
}

function CrawlSegment({
  items,
  decorative,
  segmentRef,
}: {
  items: PromoTickerItem[];
  decorative?: boolean;
  segmentRef?: RefObject<HTMLDivElement | null>;
}) {
  return (
    <div ref={segmentRef} className="ebs-segment" aria-hidden={decorative || undefined}>
      {items.map((item, index) => (
        <PromoLink
          key={`${decorative ? "dup" : "live"}-${item.channelNumber}-${index}`}
          item={item}
          decorative={decorative}
        />
      ))}
    </div>
  );
}

function CrawlTrack({ items }: { items: PromoTickerItem[] }) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const segmentRef = useRef<HTMLDivElement | null>(null);
  const [tiles, setTiles] = useState(() => promoMarqueeTiles(items.length));
  const [durationSec, setDurationSec] = useState(40);

  const segmentItems = useMemo(() => tilePromoItems(items, tiles), [items, tiles]);

  useEffect(() => {
    setTiles(promoMarqueeTiles(items.length));
  }, [items]);

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const segment = segmentRef.current;
    if (!viewport || !segment || items.length === 0) return;

    const sync = () => {
      const viewportWidth = viewport.clientWidth;
      const segmentWidth = segment.scrollWidth;
      if (viewportWidth <= 0 || segmentWidth <= 0) return;

      const widthPerTile = segmentWidth / Math.max(1, tiles);
      // Fill at least ~1.25 viewports per half so the seam never shows empty amber.
      const needed = Math.max(
        promoMarqueeTiles(items.length),
        Math.ceil((viewportWidth * 1.25) / Math.max(1, widthPerTile)),
      );
      if (needed > tiles) {
        setTiles(needed);
        return;
      }

      setDurationSec(Math.max(18, segmentWidth / CRAWL_PX_PER_SEC));
    };

    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(viewport);
    observer.observe(segment);
    return () => observer.disconnect();
  }, [items, tiles, segmentItems.length]);

  return (
    <div ref={viewportRef} className="ebs-viewport min-w-0 flex-1 overflow-hidden py-1.5">
      <div className="ebs-track" style={{ animationDuration: `${durationSec}s` }}>
        <CrawlSegment items={segmentItems} segmentRef={segmentRef} />
        <CrawlSegment items={segmentItems} decorative />
      </div>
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
        <CrawlTrack items={items} />
        <button
          type="button"
          data-testid="ebs-tone-toggle"
          aria-pressed={muted}
          aria-label={muted ? "Unmute promo alert tone" : "Mute promo alert tone"}
          onClick={toggleMute}
          className="display shrink-0 border-l border-[#7a1c12]/40 px-2 text-[12px] leading-none tracking-widest text-[#3a2a10] hover:bg-[#f0b83a] sm:px-3 sm:text-[10px]"
        >
          <span className="sm:hidden" aria-hidden>
            {muted ? "🔇" : "♪"}
          </span>
          <span className="hidden sm:inline">{muted ? "TONE OFF" : "TONE"}</span>
        </button>
      </div>
    </div>
  );
}
