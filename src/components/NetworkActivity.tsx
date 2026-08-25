"use client";

import { useEffect, useState } from "react";
import { formatPublicActivityLine, type PublicActivityEvent } from "@/lib/network-activity";
import { parseStableTimestampMs } from "@/lib/relative-time";

type Props = {
  events: PublicActivityEvent[];
  generatedAt: string;
};

export function NetworkActivity({ events, generatedAt }: Props) {
  const snapshotNowMs = parseStableTimestampMs(generatedAt) ?? 0;
  const [liveNowMs, setLiveNowMs] = useState<number | null>(null);
  const nowMs = liveNowMs ?? snapshotNowMs;

  useEffect(() => {
    setLiveNowMs(Date.now());
  }, [generatedAt]);

  return (
    <section className="mx-auto mt-10 w-full max-w-4xl px-4" data-testid="live-from-the-network">
      <h2 className="display text-center text-sm tracking-[0.25em] text-amber-500">
        LIVE FROM THE NETWORK
      </h2>
      {events.length === 0 ? (
        <div className="mt-3 text-center">
          <p data-testid="activity-empty" className="display text-sm text-[#9dffb0]">
            THE AIRWAVES ARE QUIET
          </p>
          <p className="mt-1 text-xs text-[#8a8173]">The first broadcast has yet to begin.</p>
        </div>
      ) : (
        <ol className="mt-3 space-y-1.5 text-center text-sm text-[#c8bfb0]">
          {events.map((event) => (
            <li key={event.spectatorKey} data-testid="activity-row">
              {formatPublicActivityLine(event, nowMs)}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
