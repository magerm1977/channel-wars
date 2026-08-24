import { NextResponse } from "next/server";
import { loadPublicState } from "@/lib/public-state";
import { cacheControlForPublicState } from "@/lib/ops";

export const runtime = "nodejs";

export async function GET() {
  const state = await loadPublicState();
  return NextResponse.json(state, {
    headers: {
      "Cache-Control": cacheControlForPublicState(),
    },
  });
}
