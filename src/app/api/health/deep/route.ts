import { NextResponse } from "next/server";
import { isAdminRequest } from "@/lib/admin-auth";
import { isDemoMode } from "@/lib/config";
import { resolveAppMode } from "@/lib/ops";
import { getServiceClient } from "@/lib/supabase/admin";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const limited = rejectIfLimited(request, "admin");
  if (limited) return limited;

  if (!isAdminRequest(request.headers, request.headers.get("cookie"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let supabase: "skipped" | "up" | "down" = "skipped";
  if (!isDemoMode()) {
    try {
      const { error } = await getServiceClient().from("channels").select("number").limit(1);
      supabase = error ? "down" : "up";
    } catch {
      supabase = "down";
    }
  }

  return NextResponse.json(
    {
      ok: supabase !== "down",
      mode: resolveAppMode(),
      supabase,
      timestamp: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
