"use client";

import Link from "next/link";

type Props = {
  active: "dial" | "guide";
};

export function SiteNav({ active }: Props) {
  return (
    <nav
      data-testid="site-nav"
      className="mt-4 flex flex-wrap items-center justify-center gap-3 text-xs tracking-[0.2em]"
      aria-label="Primary"
    >
      <Link
        href="/"
        data-testid="nav-dial"
        className={
          active === "dial"
            ? "display text-amber-300 underline decoration-amber-500/80 underline-offset-4"
            : "display text-[#8a8173] hover:text-amber-200"
        }
      >
        CHANNEL DIAL
      </Link>
      <span className="text-[#3a342c]" aria-hidden>
        ·
      </span>
      <Link
        href="/guide"
        data-testid="nav-guide"
        className={
          active === "guide"
            ? "display text-amber-300 underline decoration-amber-500/80 underline-offset-4"
            : "display text-[#8a8173] hover:text-amber-200"
        }
      >
        CHANNEL GUIDE
      </Link>
    </nav>
  );
}
