import { formatUsdFromCents } from "./pricing";
import { formatRelativeTime } from "./relative-time";

export const PUBLIC_ACTIVITY_TYPES = ["original_claim", "capture", "counterattack"] as const;

export type PublicActivityType = (typeof PUBLIC_ACTIVITY_TYPES)[number];

export type PublicActivityEvent = {
  spectatorKey: string;
  type: PublicActivityType;
  channelNumber: number;
  broadcasterName: string;
  amountCents: number;
  createdAt: string;
};

type RawActivityRow = {
  event_type?: unknown;
  channel_number?: unknown;
  created_at?: unknown;
  amount_cents?: unknown;
  broadcaster_id?: unknown;
  id?: unknown;
  stripe_payment_intent_id?: unknown;
  stripe_checkout_session_id?: unknown;
  client_ip?: unknown;
  user_agent?: unknown;
  metadata?: unknown;
};

function isActivityType(value: string): value is PublicActivityType {
  return (PUBLIC_ACTIVITY_TYPES as readonly string[]).includes(value);
}

function verbFor(type: PublicActivityType): "claimed" | "captured" {
  return type === "original_claim" ? "claimed" : "captured";
}

export function mapPublicActivity(
  rows: RawActivityRow[],
  broadcasterNames: Map<string, string>,
  limit = 8,
): PublicActivityEvent[] {
  const events: PublicActivityEvent[] = [];
  for (const row of rows) {
    const type = String(row.event_type ?? "");
    if (!isActivityType(type)) continue;
    const channelNumber =
      typeof row.channel_number === "number"
        ? row.channel_number
        : Number(row.channel_number);
    if (!Number.isInteger(channelNumber) || channelNumber < 1 || channelNumber > 69) continue;
    const broadcasterId = row.broadcaster_id ? String(row.broadcaster_id) : "";
    const broadcasterName = broadcasterNames.get(broadcasterId)?.trim();
    if (!broadcasterName) continue;
    const createdAt = String(row.created_at ?? "");
    if (!createdAt) continue;
    const amountCents = typeof row.amount_cents === "number" ? row.amount_cents : 0;
    events.push({
      spectatorKey: `${channelNumber}-${type}-${createdAt}`,
      type,
      channelNumber,
      broadcasterName,
      amountCents,
      createdAt,
    });
    if (events.length >= limit) break;
  }
  return events;
}

export function formatPublicActivityLine(event: PublicActivityEvent, nowMs: number): string {
  const when = formatRelativeTime(event.createdAt, nowMs);
  return `${event.broadcasterName} ${verbFor(event.type)} CH${event.channelNumber} · ${formatUsdFromCents(event.amountCents)} · ${when}`;
}

export function activityLooksPublic(payload: unknown): boolean {
  const text = JSON.stringify(payload).toLowerCase();
  const leaks = [
    "verified_email",
    "@",
    "stripe_customer",
    "cs_test",
    "cs_live",
    "pi_",
    "payment_attempt",
    "client_ip",
    "user_agent",
    "terms_version",
    "whsec_",
  ];
  return !leaks.some((leak) => (leak === "@" ? /@[a-z0-9.-]+\.[a-z]{2,}/i.test(text) : text.includes(leak)));
}
