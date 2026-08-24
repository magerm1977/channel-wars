import { NextResponse } from "next/server";
import { z } from "zod";
import { bufferStat } from "@/lib/analytics";
import { parseChannelNumber } from "@/lib/channel-identities";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  channelNumber: z.number().int(),
  kind: z.enum(["impressions", "outbound_clicks", "x_clicks", "page_views"]),
});

export async function POST(request: Request) {
  try {
    const limited = rejectIfLimited(request, "stats");
    if (limited) return NextResponse.json({ ok: true, sampled: false });

    const json = await request.json().catch(() => null);
    const parsed = schema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json({ ok: true });
    }
    const number = parseChannelNumber(parsed.data.channelNumber);
    if (!number) return NextResponse.json({ ok: true });
    bufferStat(number, parsed.data.kind);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
