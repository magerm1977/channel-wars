import { NextResponse } from "next/server";
import { parseChannelNumber } from "@/lib/channel-identities";
import { appConfig, isDemoMode } from "@/lib/config";
import { demoXRedirect } from "@/lib/dev-fixtures";
import { loadPublicState } from "@/lib/public-state";
import { getServiceClient } from "@/lib/supabase/admin";
import { trackBroadcasterClick } from "@/lib/broadcaster-click";
import { xProfileUrl } from "@/lib/urls";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ number: string }> },
) {
  const appUrl = appConfig().appUrl;
  const { number: raw } = await context.params;
  const number = parseChannelNumber(raw);
  if (!number) return NextResponse.redirect(new URL("/", appUrl));
  try {
    if (isDemoMode()) {
      const state = await loadPublicState();
      const owner = state.channels.find((channel) => channel.number === number)?.owner;
      const dest = demoXRedirect(owner?.xHandle);
      if (dest) {
        await trackBroadcasterClick({
          channelNumber: number,
          brand: owner?.name ?? `CH${number}`,
          destination: "x",
        });
        return NextResponse.redirect(dest, 302);
      }
      return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
    }

    const supabase = getServiceClient();
    const { data: channel } = await supabase
      .from("channels")
      .select("owner_broadcaster_id")
      .eq("number", number)
      .maybeSingle();
    if (!channel?.owner_broadcaster_id) {
      return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
    }
    const { data: owner } = await supabase
      .from("broadcasters")
      .select("name, x_handle, status")
      .eq("id", channel.owner_broadcaster_id)
      .maybeSingle();
    if (!owner?.x_handle || owner.status !== "active") {
      return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
    }
    await trackBroadcasterClick({
      channelNumber: number,
      brand: owner.name ?? `CH${number}`,
      destination: "x",
    });
    return NextResponse.redirect(xProfileUrl(owner.x_handle), 302);
  } catch {
    return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
  }
}
