import Link from "next/link";

export default function CheckoutSuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; ch?: string }>;
}) {
  return (
    <SuccessInner searchParams={searchParams} />
  );
}

async function SuccessInner({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; ch?: string }>;
}) {
  const params = await searchParams;
  const ch = params.ch ?? "1";
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <p className="display text-amber-400">SIGNAL PENDING</p>
      <h1 className="display mt-3 text-3xl">Payment received</h1>
      <p className="mt-4 text-sm text-[#c8bfb0]">
        Your broadcast appears after Stripe confirms the payment. That is not this page — a
        verified webhook finalizes the capture.
      </p>
      <p className="mt-4 text-sm text-[#8a8173]">
        If someone else captured this channel first, your payment is being refunded and you will
        not receive placement.
      </p>
      <Link className="mt-8 inline-block text-amber-300 underline" href={`/channel/${ch}`}>
        Return to CH{ch}
      </Link>
    </main>
  );
}
