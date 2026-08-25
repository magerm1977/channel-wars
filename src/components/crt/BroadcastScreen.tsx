"use client";

import { useState } from "react";
import type { PublicChannel } from "@/lib/types";
import { formatUsdFromCents } from "@/lib/pricing";
import { formatCrtVisitsSent } from "@/lib/visits-sent";
import { brandInitials } from "@/lib/standings";

type Props = {
  channel: PublicChannel;
  tuning: boolean;
};

export function BroadcastScreen({ channel, tuning }: Props) {
  const logoKey = `${channel.number}:${channel.owner?.logoUrl ?? ""}`;
  const [failedLogoKey, setFailedLogoKey] = useState<string | null>(null);
  const logoFailed = failedLogoKey === logoKey;

  if (tuning) {
    return (
      <div>
        <p data-testid="crt-channel" className="display text-lg text-amber-400 sm:text-2xl">
          CH {channel.number}
        </p>
        <p className="display text-2xl text-amber-400 sm:text-4xl">NO SIGNAL</p>
        <p className="mt-2 text-xs tracking-[0.3em] text-[#8a8173]">STATIC</p>
      </div>
    );
  }

  const owner = channel.owner;

  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-0.5 px-1">
      <p data-testid="crt-channel" className="display text-lg text-amber-400 sm:text-2xl">
        CH {channel.number}
      </p>
      <p data-testid="crt-identity" className="display text-sm text-[#9dffb0] sm:text-lg">
        {channel.identity}
      </p>
      {owner ? (
        <>
          <p
            data-testid="crt-on-air"
            className="mt-1 text-[10px] tracking-[0.35em] text-[#5dff7a]"
          >
            <span className="on-air-dot">●</span> ON AIR
          </p>
          <div className="mt-1.5 flex h-12 w-[7.5rem] shrink-0 items-center justify-center sm:h-14 sm:w-36">
            {owner.logoUrl && !logoFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                data-testid="crt-logo"
                src={owner.logoUrl}
                alt=""
                width={144}
                height={56}
                onError={() => setFailedLogoKey(logoKey)}
                className="h-12 w-[7.5rem] object-contain object-center sm:h-14 sm:w-36"
              />
            ) : (
              <div
                data-testid="crt-logo-fallback"
                className="flex h-12 w-12 items-center justify-center rounded-sm border border-[#1e8a38] bg-[#07140c] text-sm tracking-[0.2em] text-[#5dff7a] sm:h-14 sm:w-14"
              >
                {brandInitials(owner.name)}
              </div>
            )}
          </div>
          <p
            data-testid="crt-advertiser"
            className="display mt-1 text-base text-white sm:text-xl"
          >
            {owner.name}
          </p>
          {owner.tagline ? (
            <p
              data-testid="crt-tagline"
              className="max-w-[92%] text-[11px] leading-snug text-[#c8dcc9] sm:text-sm"
            >
              {owner.tagline}
            </p>
          ) : null}
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs">
            {owner.hasWebsite ? (
              <a
                data-testid="crt-website"
                className="text-amber-300 underline-offset-4 hover:underline"
                href={`/go/${channel.number}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                🌐 {owner.websiteHost ?? "Website"}
              </a>
            ) : null}
            {owner.hasX && owner.xHandle ? (
              <a
                data-testid="crt-x"
                className="text-amber-300 underline-offset-4 hover:underline"
                href={`/x/${channel.number}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                𝕏 @{owner.xHandle}
              </a>
            ) : null}
          </div>
          <p
            data-testid="crt-value"
            className="mt-1.5 text-[10px] tracking-[0.18em] text-[#8a8173]"
          >
            CHANNEL VALUE · {formatUsdFromCents(channel.currentValueCents)}
          </p>
          <p
            data-testid="visits-sent"
            className="text-[10px] tracking-[0.18em] text-[#8a8173]"
          >
            {formatCrtVisitsSent(channel.visitsSent)}
          </p>
          {channel.original ? (
            <p
              data-testid="original-broadcaster"
              className="text-[8px] tracking-[0.16em] text-[#6b6458]"
            >
              ORIGINAL BROADCASTER · {channel.original.name}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="mt-4 display text-xl text-[#9aa394] sm:text-3xl">📺 NO SIGNAL</p>
          <p className="mt-2 text-[10px] tracking-[0.25em] text-[#8a8173]">UNCLAIMED FREQUENCY</p>
        </>
      )}
    </div>
  );
}
