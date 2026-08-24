import { NextResponse } from "next/server";
import { signAdminToken } from "@/lib/admin-auth";
import { appConfig } from "@/lib/config";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const limited = rejectIfLimited(request, "login");
  if (limited) return limited;

  const body = (await request.json()) as { secret?: string };
  if (!body.secret || body.secret !== appConfig().adminSecret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const token = signAdminToken();
  const response = NextResponse.json({ ok: true });
  if (token) {
    response.cookies.set("cw_admin", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: true,
      path: "/",
    });
  }
  return response;
}
