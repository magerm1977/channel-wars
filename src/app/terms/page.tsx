import Link from "next/link";
function LegalPage({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <p className="display text-xs tracking-[0.3em] text-amber-500">
        <Link href="/">CHANNEL WARS</Link>
      </p>
      <h1 className="display mt-4 text-3xl text-amber-300">{title}</h1>
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-[#c8bfb0]">{children}</div>
    </main>
  );
}

export default function TermsPage() {
  return (
    <LegalPage title="Terms">
      <p>
        Channel Wars sells temporary promotional placement on fictional TV channels. Paying does not
        grant equity, investment rights, a cash-out, or ownership of a financial asset.
      </p>
      <p>
        After payment is confirmed, your broadcast remains on that channel until another buyer pays
        the displayed next capture price. Channel Wars may remove prohibited content and freeze
        channels. Placement does not guarantee visitors, clicks, or any traffic result.
      </p>
      <p>
        Purchasing placement does not permit malware, phishing, scams, impersonation, illegal
        goods, hate, explicit adult material, deceptive destinations, or processor-prohibited
        content.
      </p>
      <p>
        Report prohibited or deceptive broadcasts via the{" "}
        <Link href="/advertising-policy" className="text-amber-300 underline">
          Advertising policy
        </Link>{" "}
        page. Channel Wars may freeze a channel or remove placement.
      </p>
    </LegalPage>
  );
}
