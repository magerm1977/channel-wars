import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChannelWarsApp } from "@/components/ChannelWarsApp";
import { parseChannelNumber, getChannelIdentity } from "@/lib/channel-identities";
import { loadPublicState } from "@/lib/public-state";
import { appConfig } from "@/lib/config";

export const revalidate = 10;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ number: string }>;
}): Promise<Metadata> {
  const { number: raw } = await params;
  const number = parseChannelNumber(raw);
  if (!number) return { title: "Channel Wars" };
  const identity = getChannelIdentity(number);
  const appUrl = appConfig().appUrl;
  return {
    title: `CH${number} — ${identity} | Channel Wars`,
    description: `Tune to CH${number} ${identity} on Channel Wars.`,
    openGraph: {
      title: `CH${number} — ${identity}`,
      description: "Channel Wars. Claim. Broadcast. Declare war.",
      images: [`${appUrl}/og/channel/${number}`],
    },
  };
}

export default async function ChannelPage({
  params,
}: {
  params: Promise<{ number: string }>;
}) {
  const { number: raw } = await params;
  const number = parseChannelNumber(raw);
  if (!number) notFound();
  const state = await loadPublicState();
  return <ChannelWarsApp initialState={state} initialChannel={number} />;
}
