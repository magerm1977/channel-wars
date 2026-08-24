"use client";

import type { PublicChannel } from "@/lib/types";
import { formatUsdFromCents } from "@/lib/pricing";

type Props = {
  channels: PublicChannel[];
  active: number;
  onSelect: (n: number) => void;
};

export function ChannelGrid({ channels, active, onSelect }: Props) {
  return (
    <section aria-label="Channel dial" className="mx-auto mt-10 w-full max-w-5xl px-3">
      <h2 className="display mb-3 text-center text-sm tracking-[0.35em] text-amber-500">
        CHANNEL DIAL
      </h2>
      <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-8 md:grid-cols-10">
        {channels.map((channel) => {
          const selected = channel.number === active;
          return (
            <button
              key={channel.number}
              type="button"
              onClick={() => onSelect(channel.number)}
              data-testid={`dial-${channel.number}`}
              aria-current={selected ? "true" : undefined}
              aria-label={`Tune to channel ${channel.number} ${channel.identity}${channel.owner ? `, on air ${channel.owner.name}` : ", no signal"}`}
              className={`min-h-[52px] rounded-sm border px-1 py-1.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400 ${
                selected
                  ? "border-amber-400 bg-[#2a1f0c] shadow-[0_0_0_1px_#e8a317]"
                  : channel.owner
                    ? "border-[#1e3a24] bg-[#0c140e] hover:border-[#5dff7a]"
                    : "border-[#2a2620] bg-[#120f0c] hover:border-amber-700"
              }`}
            >
              <div
                className={`display text-[11px] ${channel.owner ? "text-[#5dff7a]" : "text-amber-200"}`}
              >
                CH{channel.number}
              </div>
              <div className="truncate text-[9px] tracking-wide text-[#8a8173]">
                {channel.identity}
              </div>
              {channel.owner ? (
                <div className="truncate text-[9px] text-[#5dff7a]">
                  {channel.owner.name} · {formatUsdFromCents(channel.currentValueCents)}
                </div>
              ) : (
                <div className="h-1 w-full bg-[repeating-linear-gradient(90deg,#333_0_2px,transparent_2px_4px)] opacity-60" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
