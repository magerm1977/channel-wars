import sharp from "sharp";
import { appConfig } from "./config";
import { getServiceClient } from "./supabase/admin";

const ALLOWED_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

export function isTrustedUploadPath(path: string | null | undefined): path is string {
  if (!path) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/i.test(path);
}

export function isControlledLogoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  if (url.startsWith("data:image/png") || url.startsWith("data:image/jpeg") || url.startsWith("data:image/webp")) {
    return true;
  }
  if (url.startsWith("data:image/svg")) return false;
  try {
    const parsed = new URL(url);
    const supabase = new URL(appConfig().supabaseUrl || "https://invalid.local");
    const bucket = appConfig().logoBucket;
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === supabase.hostname &&
      parsed.pathname.includes(`/storage/v1/object/public/${bucket}/`)
    );
  } catch {
    return false;
  }
}

export function sniffDeniedImage(buffer: Buffer, contentType: string): string | null {
  const head = buffer.subarray(0, 256).toString("utf8").toLowerCase();
  const mime = contentType.split(";")[0]!.trim().toLowerCase();
  if (mime.includes("svg") || head.includes("<svg") || head.includes("image/svg")) return "svg";
  if (
    mime.includes("text/html") ||
    mime.includes("application/javascript") ||
    mime.includes("text/javascript") ||
    head.includes("<!doctype html") ||
    head.includes("<html")
  ) {
    return "html";
  }
  if (buffer.length > appConfig().uploads.maxBytes) return "oversized";
  return null;
}

export function looksLikeSupportedRaster(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) return true;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return true;
  if (buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return true;
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) return true;
  return false;
}

export async function encodeSafeLogo(buffer: Buffer, contentType: string): Promise<Buffer> {
  const denied = sniffDeniedImage(buffer, contentType);
  if (denied) throw new Error(denied);
  if (!looksLikeSupportedRaster(buffer) && !ALLOWED_MIME.has(contentType.split(";")[0]!.trim().toLowerCase())) {
    throw new Error("unsupported");
  }
  return sharp(buffer, { failOn: "truncated" })
    .rotate()
    .resize(512, 512, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

export async function storeEncodedLogo(output: Buffer, objectPath: string, upsert = false): Promise<string> {
  const supabase = getServiceClient();
  const bucket = appConfig().logoBucket;
  const { error } = await supabase.storage.from(bucket).upload(objectPath, output, {
    contentType: "image/webp",
    upsert,
  });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(objectPath).data.publicUrl;
}
