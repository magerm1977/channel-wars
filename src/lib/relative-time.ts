const HAS_TIMEZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/** Parse an ISO-like timestamp without using the local timezone (Node vs browser). Never Date.now(). */
export function parseStableTimestampMs(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const normalized = HAS_TIMEZONE.test(trimmed)
    ? trimmed
    : `${trimmed.includes("T") ? trimmed : trimmed.replace(" ", "T")}Z`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

export function formatRelativeTime(iso: string, nowMs: number): string {
  const then = parseStableTimestampMs(iso);
  if (then === null) return "";
  const deltaSec = Math.max(0, Math.floor((nowMs - then) / 1000));
  if (deltaSec < 60) return `${Math.max(1, deltaSec)}s ago`;
  const minutes = Math.floor(deltaSec / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}
