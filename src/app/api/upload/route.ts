import { NextResponse } from "next/server";
import sharp from "sharp";
import { appConfig, isDemoMode } from "@/lib/config";
import { getServiceClient } from "@/lib/supabase/admin";
import { assertUploadsEnabled, UploadsDisabledError, UPLOADS_PAUSED_MESSAGE } from "@/lib/ops";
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
    const output = await sharp(input)
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();

    const path = `${crypto.randomUUID()}.webp`;
    const supabase = getServiceClient();
    const { error } = await supabase.storage.from(appConfig().logoBucket).upload(path, output, {
      contentType: "image/webp",
      upsert: false,
    });
    if (error) {
      return NextResponse.json({ error: "Could not store logo." }, { status: 500 });
    }
    return NextResponse.json({ path });
  } catch {
    return NextResponse.json({ error: UPLOADS_PAUSED_MESSAGE }, { status: 503 });
  }
}
