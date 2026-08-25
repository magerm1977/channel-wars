import { NextResponse } from "next/server";
import { appConfig, isDemoMode } from "@/lib/config";
import { encodeSafeLogo, storeEncodedLogo } from "@/lib/logo-ingest";
import { assertUploadsEnabled, UploadsDisabledError } from "@/lib/ops";
import { rejectIfLimited } from "@/lib/expensive-route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function POST(request: Request) {
  const limited = rejectIfLimited(request, "upload");
  if (limited) return limited;

  try {
    assertUploadsEnabled();
  } catch (error) {
    if (error instanceof UploadsDisabledError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    throw error;
  }

  if (isDemoMode()) {
    return NextResponse.json({ error: "Logo upload requires storage configuration." }, { status: 503 });
  }

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing file." }, { status: 400 });
  }
  if (!ALLOWED.has(file.type) || file.name.toLowerCase().endsWith(".svg")) {
    return NextResponse.json({ error: "Use PNG, JPEG, or WebP only." }, { status: 400 });
  }
  if (file.size > appConfig().uploads.maxBytes) {
    return NextResponse.json({ error: "Logo is too large." }, { status: 400 });
  }

  try {
    const input = Buffer.from(await file.arrayBuffer());
    const output = await encodeSafeLogo(input, file.type || "application/octet-stream");
    const path = `${crypto.randomUUID()}.webp`;
    await storeEncodedLogo(output, path, false);
    return NextResponse.json({ path });
  } catch {
    return NextResponse.json({ error: "Use a PNG, JPEG, or WebP under 1 MB." }, { status: 400 });
  }
}
