import { isDemoMode } from "./config";
import { collectLogoCandidates } from "./logo-candidates";
import { encodeSafeLogo, isControlledLogoUrl, storeEncodedLogo } from "./logo-ingest";
import {
  fetchOutbound,
  LOGO_MAX_HTML_BYTES,
  LOGO_MAX_IMAGE_BYTES,
  type DnsLookup,
} from "./logo-ssrf";
import { getServiceClient } from "./supabase/admin";

const IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/x-icon",
  "image/vnd.microsoft.icon",
  "image/ico",
]);

async function ingestCandidate(
  url: string,
  objectPath: string,
  resolve?: DnsLookup,
): Promise<string | null> {
  try {
    const fetched = await fetchOutbound(
      url,
      {
        maxBytes: LOGO_MAX_IMAGE_BYTES,
        accept: "image/png,image/jpeg,image/webp,image/x-icon,*/*;q=0.2",
      },
      resolve,
    );
    const type = fetched.contentType || "application/octet-stream";
    if (type.startsWith("text/") || type.includes("svg") || type.includes("html")) return null;
    if (type.startsWith("image/") && !IMAGE_TYPES.has(type) && type !== "image/gif") return null;
    const encoded = await encodeSafeLogo(fetched.body, type);
    return await storeEncodedLogo(encoded, objectPath, true);
  } catch {
    return null;
  }
}

export async function discoverWebsiteLogo(
  websiteUrl: string,
  broadcasterId: string,
  resolve?: DnsLookup,
): Promise<string | null> {
  const objectPath = `broadcasters/${broadcasterId}/logo.webp`;
  try {
    const page = await fetchOutbound(
      websiteUrl,
      {
        maxBytes: LOGO_MAX_HTML_BYTES,
        accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.1",
      },
      resolve,
    );
    const html = page.body.toString("utf8");
    const candidates = collectLogoCandidates(html, page.url.toString());
    for (const candidate of candidates.slice(0, 8)) {
      const stored = await ingestCandidate(candidate, objectPath, resolve);
      if (stored) return stored;
    }
  } catch {
    /* try origin icons only */
  }
  try {
    const origin = new URL(websiteUrl).origin;
    for (const fallback of [
      `${origin}/apple-touch-icon.png`,
      `${origin}/apple-icon.png`,
      `${origin}/icon.png`,
      `${origin}/favicon.png`,
      `${origin}/favicon.ico`,
    ]) {
      const stored = await ingestCandidate(fallback, objectPath, resolve);
      if (stored) return stored;
    }
  } catch {
    return null;
  }
  return null;
}

export async function fillBroadcasterLogoIfMissing(broadcasterId: string): Promise<boolean> {
  try {
    if (isDemoMode()) return false;
    const supabase = getServiceClient();
    const { data } = await supabase
      .from("broadcasters")
      .select("id, website_url, logo_url")
      .eq("id", broadcasterId)
      .maybeSingle();
    if (!data?.website_url) return false;
    if (isControlledLogoUrl(data.logo_url)) return false;
    const stored = await discoverWebsiteLogo(data.website_url, data.id);
    if (!stored) return false;
    const { error } = await supabase
      .from("broadcasters")
      .update({ logo_url: stored, updated_at: new Date().toISOString() })
      .eq("id", data.id);
    return !error;
  } catch (error) {
    console.error("logo discovery failed", error);
    return false;
  }
}
