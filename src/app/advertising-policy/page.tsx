import Link from "next/link";
export default function AdvertisingPolicyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <p className="display text-xs tracking-[0.3em] text-amber-500">
        <Link href="/">CHANNEL WARS</Link>
      </p>
      <h1 className="display mt-4 text-3xl text-amber-300">Advertising policy</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#c8bfb0]">
        <p>Broadcasts are rendered from structured fields only. No advertiser HTML, JS, or iframes.</p>
        <p>
          Channel Wars may reject or remove malware, phishing, scams, impersonation, illegal
          products, hateful content, explicit adult material, deceptive destinations, malicious
          redirects, URL shorteners used to hide destinations, and anything that violates
          payment-processor rules.
        </p>
        <p>
          Report prohibited content using this page as the takedown path. Channel Wars may freeze
          the channel or remove the current broadcast. Buying placement is not permission to run
          prohibited content and does not guarantee visitor traffic.
        </p>
      </div>
    </main>
  );
}
