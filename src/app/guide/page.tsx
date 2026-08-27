import { ChannelGuide } from "@/components/ChannelGuide";
import { loadPublicState } from "@/lib/public-state";

export const revalidate = 10;

export default async function GuidePage() {
  const state = await loadPublicState();
  return <ChannelGuide initialState={state} />;
}
