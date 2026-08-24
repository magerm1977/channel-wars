import { NextResponse } from "next/server";
import { isDemoMode } from "@/lib/config";
import { getServiceClient } from "@/lib/supabase/admin";
import { isAdminRequest } from "@/lib/admin-auth";
import { revalidatePath } from "next/cache";
import { invalidatePublicStateCache } from "@/lib/public-cache";
import { setRuntimeOps, type AppMode } from "@/lib/ops";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type FlagBody = {
  key?: string;
  enabled?: boolean;
  value?: string;
  channel?: number;
  domain?: string;
  mode?: AppMode;
  purchasesEnabled?: boolean;
  uploadsEnabled?: boolean;
  analyticsEnabled?: boolean;
};

function isMode(value: unknown): value is AppMode {
  return value === "normal" || value === "defense" || value === "lockdown";
}

export async function POST(request: Request) {
  const limited = rejectIfLimited(request, "admin");
  if (limited) return limited;

  if (!isAdminRequest(request.headers, request.headers.get("cookie"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = (await request.json()) as FlagBody;
  if (isDemoMode()) {
    applyRuntime(body);
    invalidatePublicStateCache();
    return NextResponse.json({ ok: true, demo: true });
  }
  const supabase = getServiceClient();
  if (body.key) {
    const value =
      body.key === "app_mode" && isMode(body.value)
        ? { value: body.value }
        : { enabled: Boolean(body.enabled) };
    await supabase.from("app_settings").upsert({
      key: body.key,
      value,
      updated_at: new Date().toISOString(),
    });
  }
  if (isMode(body.mode)) {
    await supabase.from("app_settings").upsert({
      key: "app_mode",
      value: { value: body.mode },
      updated_at: new Date().toISOString(),
    });
  }
  if (typeof body.purchasesEnabled === "boolean") {
    await supabase.from("app_settings").upsert({
      key: "purchases_enabled",
      value: { enabled: body.purchasesEnabled },
      updated_at: new Date().toISOString(),
    });
  }
  if (typeof body.uploadsEnabled === "boolean") {
    await supabase.from("app_settings").upsert({
      key: "uploads_enabled",
      value: { enabled: body.uploadsEnabled },
      updated_at: new Date().toISOString(),
    });
  }
  if (typeof body.analyticsEnabled === "boolean") {
    await supabase.from("app_settings").upsert({
      key: "analytics_enabled",
      value: { enabled: body.analyticsEnabled },
      updated_at: new Date().toISOString(),
    });
  }
  if (body.channel) {
    await supabase.from("channels").update({ frozen: true }).eq("number", body.channel);
  }
  if (body.domain) {
    await supabase.from("blocked_domains").upsert({ domain: body.domain.toLowerCase() });
  }
  applyRuntime(body);
  invalidatePublicStateCache();
  revalidatePath("/");
  revalidatePath("/api/public-state");
  return NextResponse.json({ ok: true });
}

function applyRuntime(body: FlagBody) {
  setRuntimeOps({
    mode: isMode(body.mode) ? body.mode : isMode(body.value) ? body.value : undefined,
    purchasesEnabled:
      typeof body.purchasesEnabled === "boolean"
        ? body.purchasesEnabled
        : body.key === "purchases_paused"
          ? !body.enabled
          : undefined,
    uploadsEnabled: body.uploadsEnabled,
    analyticsEnabled: body.analyticsEnabled,
  });
}
