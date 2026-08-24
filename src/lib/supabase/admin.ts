import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { requireServerConfig } from "../config";

let cached: SupabaseClient | null = null;

export function getServiceClient(): SupabaseClient {
  if (cached) return cached;
  const config = requireServerConfig();
  cached = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cached;
}
