import { NextResponse } from "next/server";
import { parseChannelNumber } from "@/lib/channel-identities";
import { appConfig, isDemoMode } from "@/lib/config";
import { demoWebsiteRedirect } from "@/lib/dev-fixtures";
import { loadPublicState } from "@/lib/public-state";
import { getServiceClient } from "@/lib/supabase/admin";
import { recordOutboundVisit } from "@/lib/analytics";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  context: { params: Promise<{ number: string }> },
) {
  const appUrl = appConfig().appUrl;
  const { number: raw } = await context.params;
  const number = parseChannelNumber(raw);
  if (!number) {
    return NextResponse.redirect(new URL("/", appUrl));
  }
  try {
    if (isDemoMode()) {
      const state = await loadPublicState();
      const owner = state.channels.find((channel) => channel.number === number)?.owner;
      const dest = demoWebsiteRedirect(owner?.websiteHost);
      if (dest) {
        try {
          await recordOutboundVisit(number, "website");
        } catch {
          /* never block */
        }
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
      .select("website_url, status")
      .eq("id", channel.owner_broadcaster_id)
      .maybeSingle();

    if (!owner?.website_url || owner.status !== "active") {
      return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
    }

    try {
      await recordOutboundVisit(number, "website");
    } catch {
      /* never block the outbound send */
    }
    return NextResponse.redirect(owner.website_url, 302);
  } catch {
    return NextResponse.redirect(new URL(`/channel/${number}`, appUrl));
  }
}
