const ICON_REL = /^(apple-touch-icon(-precomposed)?|icon|shortcut icon|mask-icon)$/i;
const LOGOISH = /logo|icon|favicon|mark|brand|wordmark|apple-touch/i;

export function resolvePageUrl(href: string, pageUrl: string): string | null {
  try {
    return new URL(href, pageUrl).toString();
  } catch {
    return null;
  }
}

function attributes(tag: string): Map<string, string> {
  const attrs = new Map<string, string>();
  const re = /([:\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(tag))) {
    attrs.set(match[1]!.toLowerCase(), match[2] ?? match[3] ?? match[4] ?? "");
  }
  return attrs;
}

function relTokens(rel: string): string[] {
  return rel
    .toLowerCase()
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function isOgImageSuitable(imageUrl: string, extras?: { width?: number; height?: number }): boolean {
  const path = (() => {
    try {
      return `${new URL(imageUrl).pathname} ${imageUrl}`;
    } catch {
      return imageUrl;
    }
  })();
  if (LOGOISH.test(path)) return true;
  const width = extras?.width ?? 0;
  const height = extras?.height ?? 0;
  if (width > 0 && height > 0) {
    const ratio = width / height;
    if (ratio >= 0.45 && ratio <= 2.4 && width <= 1200 && height <= 1200) return true;
  }
  return false;
}

export function collectLogoCandidates(html: string, pageUrl: string): string[] {
  const ranked: Array<{ rank: number; href: string }> = [];
  const seen = new Set<string>();

  function add(href: string | null, rank: number) {
    if (!href) return;
    const absolute = resolvePageUrl(href, pageUrl);
    if (!absolute || seen.has(absolute)) return;
    seen.add(absolute);
    ranked.push({ rank, href: absolute });
  }

  for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
    const attrs = attributes(tag);
    const rels = relTokens(attrs.get("rel") ?? "");
    const href = attrs.get("href");
    if (!href || !rels.some((rel) => ICON_REL.test(rel))) continue;
    const type = (attrs.get("type") ?? "").toLowerCase();
    if (type.includes("svg")) continue;
    if (rels.some((rel) => rel.startsWith("apple-touch-icon"))) add(href, 10);
    else if (type.includes("png") || type.includes("jpeg") || type.includes("webp")) add(href, 20);
    else if (rels.includes("icon")) add(href, 30);
    else add(href, 40);
  }

  const ogImage = html.match(
    /<meta[^>]+(?:property|name)=["']og:image["'][^>]*>/i,
  );
  const ogTag = ogImage?.[0];
  if (ogTag) {
    const attrs = attributes(ogTag);
    const content = attrs.get("content") ?? attrs.get("value");
    const width = Number(
      attributes(
        html.match(/<meta[^>]+(?:property|name)=["']og:image:width["'][^>]*>/i)?.[0] ?? "",
      ).get("content") ?? 0,
    );
    const height = Number(
      attributes(
        html.match(/<meta[^>]+(?:property|name)=["']og:image:height["'][^>]*>/i)?.[0] ?? "",
      ).get("content") ?? 0,
    );
    if (content && isOgImageSuitable(resolvePageUrl(content, pageUrl) ?? content, { width, height })) {
      add(content, 50);
    }
  }

  try {
    const origin = new URL(pageUrl).origin;
    add(`${origin}/apple-touch-icon.png`, 80);
    add(`${origin}/apple-icon.png`, 81);
    add(`${origin}/icon.png`, 82);
    add(`${origin}/favicon.png`, 85);
    add(`${origin}/favicon.ico`, 90);
  } catch {
    /* ignore */
  }

  return ranked.sort((a, b) => a.rank - b.rank).map((row) => row.href);
}
