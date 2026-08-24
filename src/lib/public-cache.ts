import type { PublicState } from "./types";
import { publicCacheSeconds } from "./ops";

let snapshot: { state: PublicState; fetchedAt: number } | null = null;

export function rememberPublicState(state: PublicState) {
  if (state.availability === "unavailable") return;
  snapshot = { state, fetchedAt: Date.now() };
}

export function peekPublicState(): PublicState | null {
  return snapshot?.state ?? null;
}

export function freshPublicState(): PublicState | null {
  if (!snapshot) return null;
  const ageMs = Date.now() - snapshot.fetchedAt;
  if (ageMs > publicCacheSeconds() * 1000) return null;
  return snapshot.state;
}

export function invalidatePublicStateCache() {
  snapshot = null;
}
