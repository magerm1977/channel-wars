import type { PublicChannel } from "./types";

export function shareTextForChannel(channel: PublicChannel, _leaderName: string | null): string {
  void _leaderName;
  if (!channel.owner) {
    return `No signal on CH${channel.number} — ${channel.identity}. Claim it on Channel Wars.`;
  }
  if (channel.captureCount <= 1) {
    return `We're on the air 📺\n${channel.owner.name} just claimed CH${channel.number} — ${channel.identity} on Channel Wars.`;
  }
  return `Signal hijacked 📡\n${channel.owner.name} just captured CH${channel.number} — ${channel.identity}.`;
}

export function leaderShareText(name: string, count: number): string {
  return `We took over the TV 👑📺\n${name} now controls ${count} of 69 channels on Channel Wars.`;
}

export function xIntentUrl(text: string, url?: string): string {
  const params = new URLSearchParams({ text });
  if (url) params.set("url", url);
  return `https://x.com/intent/tweet?${params.toString()}`;
}
