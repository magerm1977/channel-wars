import { CHANNEL_COUNT, type ChannelNumber, parseChannelNumber } from "./channel-identities";

export function wrapChannelNumber(next: number): ChannelNumber {
  const wrapped = ((((next - 1) % CHANNEL_COUNT) + CHANNEL_COUNT) % CHANNEL_COUNT) + 1;
  return wrapped as ChannelNumber;
}

export function nextChannelNumber(current: number): ChannelNumber {
  return wrapChannelNumber(current + 1);
}

export function previousChannelNumber(current: number): ChannelNumber {
  return wrapChannelNumber(current - 1);
}

export function channelFromPathname(pathname: string, search = ""): ChannelNumber | null {
  const channelMatch = pathname.match(/^\/channel\/([^/]+)\/?$/);
  if (channelMatch) return parseChannelNumber(channelMatch[1]);
  const params = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  return parseChannelNumber(params.get("ch") ?? "");
}
