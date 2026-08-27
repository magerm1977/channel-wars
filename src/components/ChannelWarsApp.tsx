"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Television } from "./crt/Television";
import { BroadcastScreen } from "./crt/BroadcastScreen";
import { ChannelGrid } from "./ChannelGrid";
import { CaptureSheet } from "./CaptureSheet";
import { NetworkActivity } from "./NetworkActivity";
import { PromoTicker } from "./PromoTicker";
import { SiteNav } from "./SiteNav";
import { CHANNEL_COUNT } from "@/lib/channel-identities";
import { formatUsdFromCents } from "@/lib/pricing";
import { formatVisitsSent } from "@/lib/visits-sent";
import { shareTextForChannel, xIntentUrl } from "@/lib/share";
import { wrapChannelNumber, channelFromPathname, landingChannelNumber } from "@/lib/channel-tune";
import { CHECKOUT_UNAVAILABLE_MESSAGE, buildDevNetwork } from "@/lib/dev-fixtures";
import { TV_STATIC_SOUND_SRC } from "@/lib/security-headers";
import { TUNE_STATIC_MS, UNCLAIMED_STATIC_VOLUME, shouldPlayStatic } from "@/lib/tv-static";
import type { PublicState } from "@/lib/types";

type Props = {
  initialState: PublicState;
  initialChannel: number;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function syncChannelUrl(channelNumber: number) {
  const next = `/channel/${channelNumber}`;
  if (window.location.pathname !== next || window.location.search) {
    window.history.pushState({ channelNumber }, "", next);
  }
}

export function ChannelWarsApp({ initialState, initialChannel }: Props) {
  const [state, setState] = useState(initialState);
  const [channelNumber, setChannelNumber] = useState(initialChannel);
  const [tuning, setTuning] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [powerOn, setPowerOn] = useState(true);
  const [leaderGlitch, setLeaderGlitch] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const tuneGeneration = useRef(0);
  const staticAudioRef = useRef<HTMLAudioElement | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const channel = useMemo(
    () => state.channels.find((item) => item.number === channelNumber) ?? state.channels[0],
    [state.channels, channelNumber],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setPowerOn(false), 1100);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const onPop = () => {
      const fromUrl = channelFromPathname(window.location.pathname, window.location.search);
      if (fromUrl) {
        setChannelNumber(fromUrl);
        return;
      }
      setChannelNumber(landingChannelNumber(stateRef.current));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    const id = window.setInterval(async () => {
      const response = await fetch("/api/public-state");
      if (!response.ok) return;
      const next = (await response.json()) as PublicState;
      setState((prev) => {
        const prevLeader = prev.leader?.broadcaster.id ?? null;
        const nextLeader = next.leader?.broadcaster.id ?? null;
        if (prevLeader !== nextLeader) {
          setLeaderGlitch(true);
          window.setTimeout(() => setLeaderGlitch(false), 800);
        }
        return next;
      });
    }, 10000);
    return () => window.clearInterval(id);
  }, []);

  function stopStaticAudio() {
    const audio = staticAudioRef.current;
    if (!audio) return;
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      /* jsdom */
    }
  }

  function syncStaticAudio() {
    const audio = staticAudioRef.current;
    if (!audio) return;
    const play = shouldPlayStatic({
      soundEnabled,
      reducedMotion: prefersReducedMotion(),
      visible: document.visibilityState === "visible",
      tuning,
      claimed: Boolean(channel.owner),
    });
    if (!play) {
      stopStaticAudio();
      return;
    }
    audio.volume = UNCLAIMED_STATIC_VOLUME;
    void audio.play().catch(() => undefined);
  }

  useEffect(() => {
    syncStaticAudio();
  }, [channel.number, channel.owner, soundEnabled, tuning]);

  useEffect(() => {
    const onVisibility = () => syncStaticAudio();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      stopStaticAudio();
    };
  }, [channel.number, channel.owner, soundEnabled, tuning]);

  useEffect(() => {
    if (state.availability === "unavailable") return;
    if (state.mode === "lockdown") return;
    void fetch("/api/stats", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ channelNumber, kind: "impressions" }),
    }).catch(() => undefined);
  }, [channelNumber, state.availability, state.mode]);

  function tune(next: number) {
    const wrapped = wrapChannelNumber(next);
    setChannelNumber(wrapped);
    syncChannelUrl(wrapped);
    const generation = ++tuneGeneration.current;
    if (prefersReducedMotion()) {
      setTuning(false);
      return;
    }
    setTuning(true);
    window.setTimeout(() => {
      if (tuneGeneration.current === generation) setTuning(false);
    }, TUNE_STATIC_MS);
  }

  function toggleSound() {
    if (soundEnabled) {
      stopStaticAudio();
      setSoundEnabled(false);
      return;
    }
    setSoundEnabled(true);
  }

  const networkDown = state.availability === "unavailable";
  const checkoutReady = Boolean(
    (state.payments?.stripeConfigured || state.payments?.demoPurchases) &&
      !networkDown &&
      !state.flags.readOnly &&
      !state.flags.purchasesPaused &&
      !channel.frozen &&
      !(channel.owner ? state.flags.capturesPaused : state.flags.claimsPaused),
  );

  const share = shareTextForChannel(channel, state.leader?.broadcaster.name ?? null);

  return (
    <div className="pb-16">
      <PromoTicker channels={state.channels} />
      {state.availability !== "live" ? (
        <p className="bg-[#3a1c12] px-4 py-2 text-center text-xs text-amber-200">
          {state.availability === "unavailable"
            ? "The network directory is temporarily offline. Cached channels are identities only — not a live $5 land grab."
            : "Public listings may be a few seconds behind while the origin recovers."}
        </p>
      ) : null}
      {state.mode !== "normal" ? (
        <p className="bg-[#1c1812] px-4 py-1 text-center text-[11px] uppercase tracking-widest text-[#8a8173]">
          {state.mode} mode
        </p>
      ) : null}
      <header className="px-4 pb-6 pt-8 text-center">
        <p className="display text-xs tracking-[0.5em] text-amber-500">CONTROL THE AIRWAVES</p>
        <h1 className="display mt-2 text-4xl text-amber-300 sm:text-6xl">CHANNEL WARS</h1>
        <p className="mt-3 text-sm text-[#c8bfb0] sm:text-base">69 channels. One owner each.</p>
        <p className="text-sm text-[#8a8173]">Claim a signal. Build your network. Declare war.</p>
        <p className="mt-2 text-xs tracking-wide text-[#6b6458]">
          Control the most channels and your brand takes over the TV.
        </p>
        <SiteNav active="dial" />
      </header>

      <div className="relative z-10 pb-4">
        <Television
          channelNumber={channel.number}
          leaderName={state.leader?.broadcaster.name ?? null}
          leaderChannels={state.leader?.channelsControlled ?? null}
          leaderGlitch={leaderGlitch}
          staticHeavy={tuning}
          powerOn={powerOn}
          onPrev={() => tune(channel.number - 1)}
          onNext={() => tune(channel.number + 1)}
        >
          <BroadcastScreen channel={channel} tuning={tuning} />
        </Television>
      </div>

      <div className="sticky bottom-3 z-20 mx-auto mt-5 flex max-w-xl flex-col items-center gap-3 px-4 sm:static sm:bottom-auto">
        <button
          type="button"
          data-testid="claim-cta"
          onClick={() => setSheetOpen(true)}
          className="display w-full rounded-sm bg-amber-500 px-4 py-3 text-black shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {channel.owner
            ? `⚔ DECLARE WAR — ${formatUsdFromCents(channel.nextCapturePriceCents)}`
            : `CLAIM THIS CHANNEL — ${formatUsdFromCents(channel.nextCapturePriceCents)}`}
        </button>
        {state.debug?.showcase ? (
          <button
            type="button"
            data-testid="qa-leader-shift"
            className="text-[10px] tracking-wide text-[#5a5348] underline-offset-4 hover:underline"
            onClick={() => {
              const next = buildDevNetwork(state, "leader-shift");
              const prevLeader = state.leader?.broadcaster.id ?? null;
              const nextLeader = next.leader?.broadcaster.id ?? null;
              setState(next);
              if (prevLeader !== nextLeader && !prefersReducedMotion()) {
                setLeaderGlitch(true);
                window.setTimeout(() => setLeaderGlitch(false), 700);
              }
            }}
          >
            QA: shift network leader
          </button>
        ) : null}
        {!checkoutReady ? (
          <p className="text-xs text-[#8a8173]">
            {networkDown
              ? "Live checkout is paused while the directory is offline. You can still complete the claim form."
              : CHECKOUT_UNAVAILABLE_MESSAGE}
          </p>
        ) : null}
        <div className="relative z-30 flex w-full flex-wrap items-center justify-center gap-x-4 gap-y-2 overflow-visible text-sm">
          <button
            type="button"
            data-testid="sound-toggle"
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? "Mute TV static" : "Enable TV static"}
            className="inline-block shrink-0 text-amber-200 underline decoration-amber-200/80 underline-offset-4 hover:text-amber-100"
            onClick={toggleSound}
          >
            {soundEnabled ? "SOUND ON" : "SOUND OFF"}
          </button>
          <a className="shrink-0 text-amber-300 underline-offset-4 hover:underline" href={xIntentUrl(share)}>
            Share on X
          </a>
          <button
            type="button"
            className="shrink-0 text-[#c8bfb0] underline-offset-4 hover:underline"
            onClick={() =>
              void navigator.clipboard.writeText(`${window.location.origin}/channel/${channel.number}`)
            }
          >
            Copy link
          </button>
        </div>
      </div>

      <section className="mx-auto mt-10 max-w-xl px-4 text-center">
        {networkDown ? (
          <p className="text-sm text-[#8a8173]">
            Live ownership data is unavailable. Channel identities remain on screen.
          </p>
        ) : state.originalsComplete ? (
          <p className="display text-amber-400">THE ORIGINAL 69 ARE COMPLETE</p>
        ) : (
          <>
            <p className="display text-lg text-[#9dffb0]">
              {state.originalClaimed} / {CHANNEL_COUNT} ORIGINAL SIGNALS CLAIMED
            </p>
            <p className="mt-1 text-sm text-[#8a8173]">
              {state.originalRemaining} ORIGINAL BROADCASTS REMAIN
            </p>
          </>
        )}
      </section>

      <ChannelGrid channels={state.channels} active={channel.number} onSelect={(n) => tune(n)} />

      <section className="mx-auto mt-10 grid w-full max-w-4xl gap-6 px-4 sm:grid-cols-2">
        <div>
          <h2 className="display text-sm tracking-[0.25em] text-amber-500">BROADCASTERS</h2>
          <ol className="mt-2 space-y-1 text-sm">
            {state.broadcasterRanks.length === 0 ? (
              <li className="text-[#8a8173]">No networks on the air yet.</li>
            ) : (
              state.broadcasterRanks.map((row) => {
                const isLeader = state.leader?.broadcaster.id === row.broadcaster.id;
                return (
                  <li key={row.broadcaster.id} data-testid={isLeader ? "leaderboard-leader" : undefined}>
                    {isLeader ? "★ " : `#${row.rank} `}
                    {row.broadcaster.name} — {row.channelsControlled}/69 — {formatVisitsSent(row.visitsSent)}
                    {isLeader ? " — NETWORK LEADER" : ""}
                  </li>
                );
              })
            )}
          </ol>
        </div>
        <div>
          <h2 className="display text-sm tracking-[0.25em] text-amber-500">CHANNEL VALUE</h2>
          <ol className="mt-2 space-y-1 text-sm">
            {state.channelRanks.length === 0 ? (
              <li className="text-[#8a8173]">Every channel still starts at $5.</li>
            ) : (
              state.channelRanks.map((row) => (
                <li key={row.number}>
                  #{row.rank} CH{row.number} — {row.identity} — {formatUsdFromCents(row.valueCents)}
                </li>
              ))
            )}
          </ol>
        </div>
      </section>

      <NetworkActivity events={state.recentEvents} generatedAt={state.generatedAt} />

      <section className="mx-auto mt-14 max-w-2xl px-4 pb-8">
        <h2 className="display text-center text-sm tracking-[0.3em] text-amber-500">HOW IT WORKS</h2>
        <ol className="mt-4 space-y-2 text-sm leading-relaxed text-[#c8bfb0]">
          <li>1. Claim an open channel.</li>
          <li>2. Broadcast your business.</li>
          <li>3. Declare war on occupied channels.</li>
          <li>4. Every capture raises the channel&apos;s value.</li>
          <li>5. Control the most channels and your brand takes over the TV.</li>
        </ol>
        <p className="mt-6 text-xs leading-relaxed text-[#6b6458]">
          You are buying temporary promotional placement, not equity, not an investment, and not a
          cash-out asset. Another broadcaster can capture the signal by paying the displayed next
          price.
        </p>
      </section>

      <audio
        ref={staticAudioRef}
        data-testid="tv-static-audio"
        src={TV_STATIC_SOUND_SRC}
        loop
        preload="auto"
        aria-hidden="true"
      />

      <CaptureSheet
        channel={channel}
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        checkoutReady={checkoutReady}
        demoPurchases={Boolean(state.payments?.demoPurchases)}
      />
    </div>
  );
}
