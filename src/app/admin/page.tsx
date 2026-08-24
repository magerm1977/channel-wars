import { cookies } from "next/headers";
import { isValidAdminToken, adminCookieName } from "@/lib/admin-auth";
import { loadPublicState } from "@/lib/public-state";
import { AdminPanel } from "@/components/AdminPanel";

export default async function AdminPage() {
  const jar = await cookies();
  const token = jar.get(adminCookieName())?.value;
  const authorized = isValidAdminToken(token);
  const state = authorized ? await loadPublicState() : null;
  return <AdminPanel authorized={authorized} state={state} />;
}
