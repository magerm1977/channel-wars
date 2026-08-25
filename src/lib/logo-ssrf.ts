import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

const blockedV4 = new BlockList();
blockedV4.addSubnet("0.0.0.0", 8, "ipv4");
blockedV4.addSubnet("10.0.0.0", 8, "ipv4");
blockedV4.addSubnet("100.64.0.0", 10, "ipv4");
blockedV4.addSubnet("127.0.0.0", 8, "ipv4");
blockedV4.addSubnet("169.254.0.0", 16, "ipv4");
blockedV4.addSubnet("172.16.0.0", 12, "ipv4");
blockedV4.addSubnet("192.0.0.0", 24, "ipv4");
blockedV4.addSubnet("192.0.2.0", 24, "ipv4");
blockedV4.addSubnet("192.168.0.0", 16, "ipv4");
blockedV4.addSubnet("198.18.0.0", 15, "ipv4");
blockedV4.addSubnet("198.51.100.0", 24, "ipv4");
blockedV4.addSubnet("203.0.113.0", 24, "ipv4");
blockedV4.addSubnet("224.0.0.0", 4, "ipv4");
blockedV4.addAddress("255.255.255.255", "ipv4");

const blockedV6 = new BlockList();
blockedV6.addAddress("::", "ipv6");
blockedV6.addAddress("::1", "ipv6");
blockedV6.addSubnet("fc00::", 7, "ipv6");
blockedV6.addSubnet("fe80::", 10, "ipv6");
blockedV6.addSubnet("ff00::", 8, "ipv6");

const BLOCKED_HOSTS = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata.google.com",
  "169.254.169.254",
]);

export const LOGO_FETCH_TIMEOUT_MS = 2500;
export const LOGO_MAX_REDIRECTS = 3;
export const LOGO_MAX_HTML_BYTES = 512_000;
export const LOGO_MAX_IMAGE_BYTES = 1_000_000;

export function isBlockedIp(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return blockedV4.check(address, "ipv4");
  if (kind === 6) {
    if (address.toLowerCase().startsWith("::ffff:")) {
      const v4 = address.slice(address.lastIndexOf(":") + 1);
      if (isIP(v4) === 4) return isBlockedIp(v4);
    }
    return blockedV6.check(address, "ipv6");
  }
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  if (!host) return true;
  if (BLOCKED_HOSTS.has(host)) return true;
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host.endsWith(".internal") || host.endsWith(".corp") || host.endsWith(".lan")) return true;
  if (host.includes("metadata.google")) return true;
  if (isIP(host) && isBlockedIp(host)) return true;
  return false;
}

export type DnsLookup = (hostname: string) => Promise<Array<{ address: string }>>;

async function defaultLookup(hostname: string): Promise<Array<{ address: string }>> {
  const records = await lookup(hostname, { all: true });
  return records.map((row) => ({ address: row.address }));
}

export async function assertSafeOutboundUrl(
  raw: string,
  resolve: DnsLookup = defaultLookup,
): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("invalid url");
  }
  const protocol = url.protocol.toLowerCase();
  if (protocol !== "https:" && protocol !== "http:") throw new Error("invalid scheme");
  if (url.username || url.password) throw new Error("userinfo");
  if (isBlockedHostname(url.hostname)) throw new Error("blocked host");
  if (protocol === "http:") url.protocol = "https:";

  if (isIP(url.hostname)) {
    if (isBlockedIp(url.hostname)) throw new Error("blocked ip");
    return url;
  }

  const records = await resolve(url.hostname);
  if (!records.length) throw new Error("unresolved host");
  for (const record of records) {
    if (isBlockedIp(record.address)) throw new Error("blocked ip");
  }
  return url;
}

export type FetchOutboundInit = {
  maxBytes: number;
  accept?: string;
};

export async function fetchOutbound(
  raw: string,
  init: FetchOutboundInit,
  resolve: DnsLookup = defaultLookup,
): Promise<{ url: URL; contentType: string; body: Buffer }> {
  let current = raw;
  for (let hop = 0; hop <= LOGO_MAX_REDIRECTS; hop += 1) {
    const url = await assertSafeOutboundUrl(current, resolve);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LOGO_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          accept: init.accept ?? "image/*,text/html;q=0.5",
          "user-agent": "ChannelWarsLogoBot/1.0",
        },
      });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location || hop === LOGO_MAX_REDIRECTS) throw new Error("redirect");
        current = new URL(location, url).toString();
        continue;
      }
      if (!response.ok) throw new Error("http");
      const contentType = (response.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
      const length = Number(response.headers.get("content-length") ?? "0");
      if (Number.isFinite(length) && length > init.maxBytes) throw new Error("too large");
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length > init.maxBytes) throw new Error("too large");
      return { url, contentType, body: buffer };
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("redirect");
}
