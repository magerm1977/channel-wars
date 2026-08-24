import { ChannelWarsApp } from "@/components/ChannelWarsApp";
import { parseChannelNumber } from "@/lib/channel-identities";
import { loadPublicState } from "@/lib/public-state";

export const revalidate = 10;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ ch?: string }>;
}) {
  const params = await searchParams;
  const state = await loadPublicState();
  const initial = parseChannelNumber(params.ch ?? "1") ?? 1;
  return <ChannelWarsApp initialState={state} initialChannel={initial} />;
}
