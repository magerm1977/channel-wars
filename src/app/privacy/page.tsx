import Link from "next/link";
export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <p className="display text-xs tracking-[0.3em] text-amber-500">
        <Link href="/">CHANNEL WARS</Link>
      </p>
      <h1 className="display mt-4 text-3xl text-amber-300">Privacy</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#c8bfb0]">
        <p>
          We collect the email, company name, tagline, website, X handle, and logo you submit to
          broadcast, plus payment records from Stripe. We log outbound clicks and channel
          impressions in aggregate.
        </p>
        <p>
          We do not sell personal data. Payment card details are handled by Stripe, not stored on
          Channel Wars servers.
        </p>
      </div>
    </main>
  );
}
