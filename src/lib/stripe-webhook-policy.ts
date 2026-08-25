const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parsePaymentAttemptId(raw: string | undefined | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const value = raw.trim();
  if (!UUID_RE.test(value)) return null;
  return value;
}

export function parseSessionChannelNumber(raw: string | undefined | null): number | null {
  if (raw === undefined || raw === null) return null;
  const trimmed = String(raw).trim();
  if (!/^[1-9]\d*$/.test(trimmed)) return null;
  const n = Number.parseInt(trimmed, 10);
  if (!Number.isInteger(n)) return null;
  return n;
}

export function sessionChannelMatchesAttempt(
  sessionChannelNumber: number | null,
  attemptChannelNumber: number,
): boolean {
  return sessionChannelNumber !== null && sessionChannelNumber === attemptChannelNumber;
}

/**
 * True when the signed Stripe event mode does not match the configured secret key.
 * Does not log or return the key.
 */
export function stripeLivemodeMismatchesKey(
  eventLivemode: boolean,
  stripeSecretKey: string,
): boolean {
  const key = stripeSecretKey.trim();
  const keyLive = key.startsWith("sk_live_") || key.startsWith("rk_live_");
  const keyTest = key.startsWith("sk_test_") || key.startsWith("rk_test_");
  if (keyLive && !eventLivemode) return true;
  if (keyTest && eventLivemode) return true;
  return false;
}

export type CaptureFinalizeStatus = {
  status: string;
  attempt_status?: string;
  stripe_refund_id?: string | null;
};

/**
 * Conflict refund is required until Stripe's refund id is stored on the attempt.
 * Duplicate event replay must still refund if the attempt is conflict_refund
 * and no refund id is recorded yet.
 */
export function shouldRefundConflict(result: CaptureFinalizeStatus): boolean {
  if (result.stripe_refund_id) return false;
  if (result.status === "conflict") return true;
  if (result.attempt_status !== "conflict_refund") return false;
  return result.status === "already_finalized" || result.status === "duplicate_event";
}
