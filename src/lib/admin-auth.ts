import { createHmac, timingSafeEqual } from "node:crypto";
import { appConfig } from "./config";

const COOKIE = "cw_admin";

export function adminCookieName() {
  return COOKIE;
}

export function signAdminToken(): string | null {
  const secret = appConfig().adminSecret;
  if (!secret) return null;
  return createHmac("sha256", secret).update("channel-wars-admin").digest("hex");
}

export function isValidAdminToken(token: string | undefined | null): boolean {
  const expected = signAdminToken();
  if (!expected || !token) return false;
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function isAdminRequest(headers: Headers, cookieHeader: string | null): boolean {
  const bearer = headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (isValidAdminToken(bearer)) return true;
  const cookie = cookieHeader
    ?.split(";")
    .map((p) => p.trim())
    .find((p) => p.startsWith(`${COOKIE}=`))
    ?.split("=")[1];
  return isValidAdminToken(cookie);
}
