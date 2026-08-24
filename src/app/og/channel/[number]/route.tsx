import { ImageResponse } from "next/og";
import { parseChannelNumber, getChannelIdentity } from "@/lib/channel-identities";
import { loadPublicState } from "@/lib/public-state";
import { formatUsdFromCents } from "@/lib/pricing";
import { cacheControlForPublicState } from "@/lib/ops";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ number: string }> },
) {
  const limited = rejectIfLimited(request, "og");
  if (limited) return limited;

  const { number: raw } = await context.params;
  const number = parseChannelNumber(raw);
  if (!number) {
    return new Response("Unknown channel", { status: 404 });
  }

  const state = await loadPublicState();
  const channel = state.channels.find((c) => c.number === number);
  const identity = getChannelIdentity(number);
  const owner = channel?.owner?.name ?? "NO SIGNAL";
  const value = channel?.owner
    ? formatUsdFromCents(channel.currentValueCents)
    : "$5";

  const image = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          background: "#120f0c",
          color: "#e8e0d0",
          padding: 72,
        }}
      >
        <div style={{ fontSize: 28, color: "#e8a317", letterSpacing: 8 }}>CHANNEL WARS</div>
        <div style={{ fontSize: 72, marginTop: 24 }}>CH{number}</div>
        <div style={{ fontSize: 40, color: "#5dff7a" }}>{identity}</div>
        <div style={{ fontSize: 36, marginTop: 28 }}>{owner}</div>
        <div style={{ fontSize: 28, marginTop: 12, color: "#8a8173" }}>{value}</div>
      </div>
    ),
    { width: 1200, height: 630 },
  );
  image.headers.set("Cache-Control", cacheControlForPublicState());
  return image;
}
