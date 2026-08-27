import { ChannelWarsApp } from "@/components/ChannelWarsApp";
import { parseChannelNumber } from "@/lib/channel-identities";
import { landingChannelNumber } from "@/lib/channel-tune";
import { loadPublicState } from "@/lib/public-state";

export const revalidate = 10;

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ ch?: string }>;
}) {
  const params = await searchParams;
  const state = await loadPublicState();
  const fromQuery = parseChannelNumber(params.ch ?? "");
  const initial = fromQuery ?? landingChannelNumber(state);
  return <ChannelWarsApp initialState={state} initialChannel={initial} />;
}
