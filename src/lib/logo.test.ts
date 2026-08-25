import { describe, expect, it } from "vitest";
import { collectLogoCandidates, isOgImageSuitable } from "./logo-candidates";
import {
  isControlledLogoUrl,
  isTrustedUploadPath,
  looksLikeSupportedRaster,
  sniffDeniedImage,
} from "./logo-ingest";
import { assertSafeOutboundUrl, isBlockedHostname, isBlockedIp } from "./logo-ssrf";

describe("logo SSRF guards", () => {
  it("rejects localhost, loopback, private, and metadata hosts", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("127.0.0.1")).toBe(true);
    expect(isBlockedHostname("10.0.0.8")).toBe(true);
    expect(isBlockedHostname("192.168.1.1")).toBe(true);
    expect(isBlockedHostname("169.254.169.254")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedIp("::1")).toBe(true);
    expect(isBlockedHostname("sparrowlaunch.com")).toBe(false);
  });

  it("refuses unsafe outbound URLs even when DNS is public", async () => {
    const publicDns = async () => [{ address: "1.1.1.1" }];
    await expect(assertSafeOutboundUrl("javascript:alert(1)", publicDns)).rejects.toThrow();
    await expect(assertSafeOutboundUrl("http://127.0.0.1/logo.png", publicDns)).rejects.toThrow();
    await expect(assertSafeOutboundUrl("https://169.254.169.254/latest", publicDns)).rejects.toThrow();
    await expect(assertSafeOutboundUrl("https://localhost/logo.png", publicDns)).rejects.toThrow();
    const safe = await assertSafeOutboundUrl("http://coachframe.io/icon.png", publicDns);
    expect(safe.protocol).toBe("https:");
  });

  it("rejects a public hostname that resolves to a private IP", async () => {
    await expect(
      assertSafeOutboundUrl("https://evil.example/logo.png", async () => [{ address: "10.1.2.3" }]),
    ).rejects.toThrow(/blocked ip/);
  });
});

describe("logo candidates", () => {
  it("prefers apple touch and icon metadata over og photos", () => {
    const html = `
      <html>
        <link rel="stylesheet" href="/app.css">
        <link rel="icon" type="image/png" href="/favicon-32.png">
        <link rel="apple-touch-icon" href="/apple-touch-icon.png">
        <meta property="og:image" content="https://cdn.example/hero-photo.jpg">
        <img src="/random-shot.jpg">
      </html>
    `;
    const urls = collectLogoCandidates(html, "https://brand.example/about");
    expect(urls[0]).toBe("https://brand.example/apple-touch-icon.png");
    expect(urls).toContain("https://brand.example/favicon-32.png");
    expect(urls).toContain("https://brand.example/favicon.png");
    expect(urls.some((url) => url.includes("hero-photo"))).toBe(false);
    expect(urls.some((url) => url.includes("random-shot"))).toBe(false);
  });

  it("accepts og:image only when it looks like a brand asset", () => {
    expect(isOgImageSuitable("https://cdn.example/assets/logo-dark.png")).toBe(true);
    expect(isOgImageSuitable("https://cdn.example/blog/vacation.jpg", { width: 1600, height: 900 })).toBe(
      false,
    );
    expect(isOgImageSuitable("https://cdn.example/square.png", { width: 400, height: 400 })).toBe(true);
  });
});

describe("logo ingest guards", () => {
  it("accepts only trusted upload object names", () => {
    expect(isTrustedUploadPath("a1b2c3d4-e5f6-7890-abcd-ef1234567890.webp")).toBe(true);
    expect(isTrustedUploadPath("../etc/passwd")).toBe(false);
    expect(isTrustedUploadPath("broadcasters/other/logo.webp")).toBe(false);
  });

  it("rejects svg, html, and oversized payloads", () => {
    expect(sniffDeniedImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'></svg>"), "image/svg+xml")).toBe(
      "svg",
    );
    expect(sniffDeniedImage(Buffer.from("<!doctype html><html>"), "text/html")).toBe("html");
    expect(sniffDeniedImage(Buffer.alloc(1_000_001), "image/png")).toBe("oversized");
    expect(looksLikeSupportedRaster(Buffer.from("<svg>"))).toBe(false);
  });

  it("does not treat arbitrary https images as controlled logos", () => {
    expect(isControlledLogoUrl("https://evil.example/logo.png")).toBe(false);
    expect(isControlledLogoUrl("data:image/svg+xml;utf8,<svg></svg>")).toBe(false);
  });
});
