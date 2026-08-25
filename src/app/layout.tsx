import type { Metadata } from "next";
import { IBM_Plex_Sans, Share_Tech_Mono } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";
import { resolvePublicAppUrl } from "@/lib/config";
import "./globals.css";

const sans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-ibm-plex-sans",
});

const display = Share_Tech_Mono({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-share-tech",
});

export const metadata: Metadata = {
  metadataBase: new URL(resolvePublicAppUrl()),
  title: "Channel Wars",
  description: "69 channels. One owner each. Claim a signal. Build your network. Declare war.",
  openGraph: {
    title: "Channel Wars",
    description: "69 channels. One owner each. Claim. Broadcast. Declare war.",
    url: "/",
    siteName: "Channel Wars",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sans.variable} ${display.variable} h-full`}>
      <body className="flex min-h-full flex-col bg-[#070605] text-[#e8e0d0] antialiased">
        {children}
        <footer className="mt-auto border-t border-[#2a241c] px-4 py-6 text-center text-xs text-[#6b6458]">
          <nav className="flex flex-wrap justify-center gap-4">
            <a href="/terms">Terms</a>
            <a href="/privacy">Privacy</a>
            <a href="/refund-policy">Refunds</a>
            <a href="/advertising-policy">Advertising</a>
          </nav>
          <p className="mt-3">
            Placement is temporary promotional advertising. Not an investment. channelwars.lol
          </p>
        </footer>
        <Analytics />
      </body>
    </html>
  );
}
