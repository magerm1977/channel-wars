"use client";

import { useState } from "react";
import type { PublicChannel } from "@/lib/types";
import { formatUsdFromCents } from "@/lib/pricing";
import { TERMS_VERSION } from "@/lib/terms";
import {
  CLAIM_REFUND_LABEL,
  CLAIM_TERMS_LABEL,
  validateClaimForm,
} from "@/lib/claim-form";
import { CHECKOUT_UNAVAILABLE_MESSAGE } from "@/lib/dev-fixtures";

type Props = {
  channel: PublicChannel;
  open: boolean;
  onClose: () => void;
  checkoutReady: boolean;
  demoPurchases: boolean;
};

export function CaptureSheet({
  channel,
  open,
  onClose,
  checkoutReady,
  demoPurchases,
}: Props) {
  const isClaim = !channel.owner;
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [demoMessage, setDemoMessage] = useState<string | null>(null);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoHint, setLogoHint] = useState<string | null>(null);

  if (!open) return null;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setDemoMessage(null);
    const form = new FormData(event.currentTarget);
    const validation = validateClaimForm({
      name: String(form.get("name") ?? ""),
      tagline: String(form.get("tagline") ?? ""),
      websiteUrl: String(form.get("websiteUrl") ?? ""),
      xHandle: String(form.get("xHandle") ?? ""),
      email: String(form.get("email") ?? ""),
      termsAccepted: form.get("terms") === "on",
      emailRequired: checkoutReady,
    });
    if (!validation.ok) {
      setError(validation.message);
      setPending(false);
      return;
    }
    if (!checkoutReady) {
      setError(CHECKOUT_UNAVAILABLE_MESSAGE);
      setPending(false);
      return;
    }
    try {
      const payload = {
        channelNumber: channel.number,
        name: String(form.get("name") ?? ""),
        tagline: String(form.get("tagline") ?? ""),
        websiteUrl: String(form.get("websiteUrl") ?? ""),
        xHandle: String(form.get("xHandle") ?? ""),
        email: String(form.get("email") ?? ""),
        logoPath,
        termsAccepted: true,
        termsVersion: TERMS_VERSION,
      };
      const response = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json()) as {
        url?: string;
        error?: string;
        demo?: boolean;
        message?: string;
      };
      if (data.demo) {
        setDemoMessage(data.message ?? "Demo checkout only. No payment was taken.");
        setPending(false);
        return;
      }
      if (!response.ok || !data.url) {
        throw new Error(data.error || CHECKOUT_UNAVAILABLE_MESSAGE);
      }
      window.location.href = data.url;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
      setPending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-title"
      data-testid="claim-sheet"
    >
      <form
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[#3a3228] bg-[#120f0c] p-5 shadow-2xl"
        onSubmit={onSubmit}
      >
        <h2 id="capture-title" data-testid="claim-title" className="display text-xl text-amber-400">
          {isClaim ? `CLAIM CH${channel.number}` : `DECLARE WAR ON CH${channel.number}`}
        </h2>
        <p className="mt-1 text-sm text-[#c8bfb0]">{channel.identity}</p>
        <p className="mt-2 text-xs text-[#8a8173]">Provide a website URL or an X handle.</p>
        {isClaim ? (
          <p className="mt-3 text-sm text-[#9dffb0]">
            Become the permanent Original Broadcaster of this channel.
          </p>
        ) : (
          <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div>
              <dt className="text-[#8a8173]">Current broadcaster</dt>
              <dd>{channel.owner?.name}</dd>
            </div>
            <div>
              <dt className="text-[#8a8173]">Current value</dt>
              <dd>{formatUsdFromCents(channel.currentValueCents)}</dd>
            </div>
          </dl>
        )}
        <p className="mt-4 text-xs uppercase tracking-[0.2em] text-[#8a8173]">
          {isClaim ? "Original claim price" : "Capture price"}
        </p>
        <p className="display text-2xl text-white" data-testid="claim-price">
          {formatUsdFromCents(channel.nextCapturePriceCents)}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-[#c8bfb0]">{CLAIM_TERMS_LABEL}</p>
        <p className="mt-2 text-xs text-[#8a8173]">{CLAIM_REFUND_LABEL}</p>

        <div className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm">
            Company / product name
            <input required name="name" maxLength={40} className="rounded-sm border border-[#3a3228] bg-[#070605] px-2.5 py-2 text-[#e8e0d0]" />
          </label>
          <label className="grid gap-1 text-sm">
            One-line tagline
            <input required name="tagline" maxLength={80} className="rounded-sm border border-[#3a3228] bg-[#070605] px-2.5 py-2 text-[#e8e0d0]" />
          </label>
          <label className="grid gap-1 text-sm">
            Website URL
            <input name="websiteUrl" placeholder="https://" className="rounded-sm border border-[#3a3228] bg-[#070605] px-2.5 py-2 text-[#e8e0d0]" />
          </label>
          <label className="grid gap-1 text-sm">
            X handle
            <input name="xHandle" placeholder="@handle" className="rounded-sm border border-[#3a3228] bg-[#070605] px-2.5 py-2 text-[#e8e0d0]" />
          </label>
          <label className="grid gap-1 text-sm">
            Email {checkoutReady ? "(required for checkout)" : "(optional until checkout is live)"}
            <input type="email" name="email" required={checkoutReady} className="rounded-sm border border-[#3a3228] bg-[#070605] px-2.5 py-2 text-[#e8e0d0]" />
          </label>
          <label className="grid gap-1 text-sm">
            Logo (optional)
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="text-xs text-[#8a8173]"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (!file) {
                  setLogoPath(null);
                  setLogoHint(null);
                  return;
                }
                const body = new FormData();
                body.append("file", file);
                void fetch("/api/upload", { method: "POST", body })
                  .then(async (response) => {
                    const data = (await response.json()) as { path?: string; error?: string };
                    if (!response.ok || !data.path) {
                      setLogoPath(null);
                      setLogoHint("Logo skipped. Initials or the website icon will be used instead.");
                      return;
                    }
                    setLogoPath(data.path);
                    setLogoHint("Logo ready.");
                  })
                  .catch(() => {
                    setLogoPath(null);
                    setLogoHint("Logo skipped. Initials or the website icon will be used instead.");
                  });
              }}
            />
            <span className="text-[11px] text-[#6b6458]">
              PNG, JPEG, or WebP. Not required — we can use your website icon, or initials.
            </span>
          </label>
          {logoHint ? <p className="text-xs text-[#8a8173]">{logoHint}</p> : null}
          <label className="flex items-start gap-2 text-sm">
            <input required type="checkbox" name="terms" className="mt-1" />
            <span>{CLAIM_TERMS_LABEL}</span>
          </label>
        </div>
        {error ? (
          <p className="mt-3 text-sm text-[#ff5a3c]" data-testid="claim-error">
            {error}
          </p>
        ) : null}
        {demoMessage ? <p className="mt-3 text-sm text-[#9dffb0]">{demoMessage}</p> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={pending}
            data-testid="claim-submit"
            className="rounded-sm bg-amber-500 px-4 py-2 font-medium text-black disabled:opacity-60"
          >
            {pending
              ? "Working…"
              : !checkoutReady
                ? CHECKOUT_UNAVAILABLE_MESSAGE
                : demoPurchases
                  ? `DEMO CHECKOUT — ${formatUsdFromCents(channel.nextCapturePriceCents)}`
                  : isClaim
                    ? `CLAIM CH${channel.number} — ${formatUsdFromCents(channel.nextCapturePriceCents)}`
                    : `DECLARE WAR — ${formatUsdFromCents(channel.nextCapturePriceCents)}`}
          </button>
          <button type="button" className="px-4 py-2 text-sm text-[#8a8173]" onClick={onClose}>
            Cancel
          </button>
        </div>
      </form>
    </div>
  );
}
