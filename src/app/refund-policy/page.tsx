import Link from "next/link";
export default function RefundPolicyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <p className="display text-xs tracking-[0.3em] text-amber-500">
        <Link href="/">CHANNEL WARS</Link>
      </p>
      <h1 className="display mt-4 text-3xl text-amber-300">Refund policy</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#c8bfb0]">
        <p>
          Completed promotional placement purchases are final and non-refundable except where
          required by law or where Channel Wars cannot deliver the purchased placement.
        </p>
        <p>
          If two buyers pay for the same channel version, only the first successful atomic capture
          is delivered. The other payment is refunded because the placement could not be delivered.
          If someone else captured this channel first, your payment is being refunded.
        </p>
        <p>
          Reaching a Stripe success page does not by itself transfer a channel. Only a verified
          webhook plus an atomic database capture finalizes placement.
        </p>
      </div>
    </main>
  );
}
