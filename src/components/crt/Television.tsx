"use client";

import type { ReactNode } from "react";
import styles from "./Television.module.css";

type Props = {
  channelNumber: number;
  children: ReactNode;
  leaderName: string | null;
  leaderChannels: number | null;
  leaderGlitch: boolean;
  staticHeavy: boolean;
  powerOn: boolean;
  onPrev: () => void;
  onNext: () => void;
};

export function Television({
  channelNumber,
  children,
  leaderName,
  leaderChannels,
  leaderGlitch,
  staticHeavy,
  powerOn,
  onPrev,
  onNext,
}: Props) {
  const hasLeader = Boolean(leaderName && leaderChannels && leaderChannels >= 2);

  return (
    <div className={styles.scene}>
      <div className={`${styles.housing} ${leaderGlitch ? styles.glitch : ""}`}>
        <div className={styles.body}>
          <div className={styles.screenWell}>
            <div className={`${styles.glass} ${powerOn ? styles.powerOn : ""}`}>
              <div className={styles.glow} />
              <div className={`${styles.noise} ${staticHeavy ? styles.heavy : ""}`} />
              <div className={styles.broadcast}>{children}</div>
              <div className={styles.scanlines} />
              <div className={styles.vignette} />
              <div className={styles.reflection} />
            </div>
          </div>
          <div className={styles.controls}>
            <div className={styles.led} aria-live="polite" data-testid="crt-led">
              CH {String(channelNumber).padStart(2, "0")}
            </div>
            <button
              type="button"
              className={styles.knob}
              onClick={onPrev}
              data-testid="tune-prev"
              aria-label="Tune to previous channel"
            >
              <div className={styles.knobMarker} />
              −
            </button>
            <button
              type="button"
              className={styles.knob}
              onClick={onNext}
              data-testid="tune-next"
              aria-label="Tune to next channel"
            >
              <div className={styles.knobMarker} />
              +
            </button>
            <div className={styles.power} aria-hidden="true" />
          </div>
        </div>
        <div className={styles.deck}>
          <div className={styles.speaker} aria-hidden="true" />
          <div
            className={`${styles.badge} ${hasLeader ? styles.trophy : ""} ${leaderGlitch ? styles.badgeSwap : ""}`}
            data-testid="tv-badge"
          >
            <div className={styles.badgeName} data-testid="tv-badge-name">
              {hasLeader ? leaderName : "CHANNEL WARS"}
            </div>
            {hasLeader ? (
              <div className={styles.badgeTitle} data-testid="tv-badge-title">
                ★ NETWORK LEADER ★
              </div>
            ) : null}
            <div className={styles.badgeMeta} data-testid="tv-badge-meta">
              {hasLeader ? `CONTROLS ${leaderChannels} / 69` : "CW-69"}
            </div>
          </div>
          <div className={styles.speaker} aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}
