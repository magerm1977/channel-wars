import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { isAdminRequest } from "@/lib/admin-auth";
import { invalidatePublicStateCache } from "@/lib/public-cache";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limited = rejectIfLimited(request, "admin");
  if (limited) return limited;

  if (!isAdminRequest(request.headers, request.headers.get("cookie"))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  invalidatePublicStateCache();
  revalidatePath("/");
  revalidatePath("/api/public-state");
  return NextResponse.json({ ok: true });
}
