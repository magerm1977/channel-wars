const BLOCKED_SCHEMES = new Set([
  "javascript",
  "data",
  "file",
  "blob",
  "vbscript",
  "about",
  "mailto",
  "tel",
  "ftp",
]);

export function normalizeXHandle(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const withoutUrl = trimmed
    .replace(/^https?:\/\/(www\.)?(twitter\.com|x\.com)\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0];
  const handle = withoutUrl.trim();
  if (!/^[A-Za-z0-9_]{1,15}$/.test(handle)) return null;
  return handle;
}

export function xProfileUrl(handle: string): string {
  return `https://x.com/${handle}`;
}

export function sanitizeWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }

  const scheme = url.protocol.replace(":", "").toLowerCase();
  if (scheme !== "https" && scheme !== "http") return null;
  if (BLOCKED_SCHEMES.has(scheme)) return null;
  if (url.username || url.password) return null;

  const host = url.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".local")) return null;
  if (/^(127\.|10\.|192\.168\.|0\.|169\.254\.)/.test(host)) return null;
  if (host === "0.0.0.0" || host === "[::1]" || host === "::1") return null;

  if (scheme === "http") {
    url.protocol = "https:";
  }

  return url.toString();
}

export function hostFromUrl(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

export function isBlockedHost(host: string, blocked: string[]): boolean {
  const normalized = host.toLowerCase().replace(/^www\./, "");
  return blocked.some((entry) => {
    const needle = entry.toLowerCase().replace(/^www\./, "");
    return normalized === needle || normalized.endsWith(`.${needle}`);
  });
}

