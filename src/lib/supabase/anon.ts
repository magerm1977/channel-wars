import { createClient } from "@supabase/supabase-js";
import { appConfig } from "../config";

export function getAnonClient() {
  const config = appConfig();
  if (!config.supabaseUrl || !config.supabaseAnonKey) {
    return null;
  }
  return createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
