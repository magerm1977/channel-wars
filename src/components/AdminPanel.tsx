"use client";

import { useState } from "react";
import type { PublicState } from "@/lib/types";

export function AdminPanel({
  authorized,
  state,
}: {
  authorized: boolean;
  state: PublicState | null;
}) {
  const [secret, setSecret] = useState("");

  async function login(event: React.FormEvent) {
    event.preventDefault();
    await fetch("/api/admin/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ secret }),
    });
    window.location.reload();
  }

  async function action(path: string, payload: Record<string, unknown> = {}) {
    await fetch(path, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    window.location.reload();
  }

  if (!authorized) {
    return (
      <main className="mx-auto max-w-sm px-4 py-16">
        <h1 className="display text-2xl text-amber-400">ADMIN</h1>
        <form className="mt-6 grid gap-3" onSubmit={login}>
          <input
            type="password"
            value={secret}
            onChange={(e) => setSecret(e.target.value)}
            className="rounded-sm border border-[#3a3228] bg-[#070605] px-3 py-2"
            placeholder="Admin secret"
          />
          <button className="bg-amber-500 px-3 py-2 text-black" type="submit">
            Enter
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="display text-2xl text-amber-400">KILL SWITCHES</h1>
      <div className="mt-6 grid gap-2 text-sm">
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { key: "purchases_paused", enabled: true })}>
          Pause all purchases
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { key: "read_only", enabled: true })}>
          Enable read-only
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { key: "claims_paused", enabled: true })}>
          Pause original claims
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { key: "captures_paused", enabled: true })}>
          Pause captures
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/revalidate")}>
          Invalidate public cache
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { mode: "defense" })}>
          Enable DEFENSE mode
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { mode: "lockdown" })}>
          Enable LOCKDOWN mode
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { purchasesEnabled: false })}>
          Pause purchases (runtime)
        </button>
        <button className="border border-[#3a3228] px-3 py-2 text-left" onClick={() => action("/api/admin/flags", { uploadsEnabled: false, analyticsEnabled: false })}>
          Disable uploads and analytics
        </button>
      </div>
      <p className="mt-3 text-xs text-[#8a8173]">
        Environment APP_MODE=lockdown cannot be weakened from this panel. Current mode:{" "}
        {state?.mode ?? "unknown"}. Availability: {state?.availability ?? "unknown"}.
      </p>
      <p className="mt-6 text-xs text-[#8a8173]">
        Originals claimed: {state?.originalClaimed ?? 0}/69. Leader:{" "}
        {state?.leader?.broadcaster.name ?? "none"}
      </p>
    </main>
  );
}
