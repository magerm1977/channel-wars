/**
 * CHANNEL WARS PRELAUNCH LOGO CLEANUP
 * DESTRUCTIVE
 * USE ONLY BEFORE PUBLIC LAUNCH
 * DO NOT RUN AFTER REAL CUSTOMERS EXIST
 *
 * Removes objects from the Supabase Storage `logos` bucket after
 * supabase/reset_prelaunch_test_data.sql. Does not delete the bucket,
 * policies, MIME allow-list, or 1 MB size limit.
 *
 * Do NOT DELETE FROM storage.objects in SQL. Use this Storage API path
 * (service role) or the Dashboard: Storage → logos → delete files.
 *
 * Required env (service role, never the anon key):
 *   NEXT_PUBLIC_SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY
 *
 * Usage:
 *   node scripts/cleanup-prelaunch-logos.mjs           # list only
 *   node scripts/cleanup-prelaunch-logos.mjs --confirm # delete listed objects
 */

import { createClient } from "@supabase/supabase-js";

const LIST_ONLY = !process.argv.includes("--confirm");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const bucket = process.env.SUPABASE_LOGO_BUCKET || "logos";

async function listPrefix(prefix) {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, {
    limit: 1000,
    sortBy: { column: "name", order: "asc" },
  });
  if (error) throw error;
  return data ?? [];
}

async function listAll(prefix = "") {
  const entries = await listPrefix(prefix);
  const files = [];
  for (const entry of entries) {
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    const isFolder = entry.id == null && !entry.metadata;
    if (isFolder) {
      files.push(...(await listAll(path)));
    } else {
      files.push(path);
    }
  }
  return files;
}

const paths = await listAll("");
console.log(`logos bucket objects: ${paths.length}`);
for (const path of paths) console.log(`  ${path}`);

if (LIST_ONLY) {
  console.log("List only. Re-run with --confirm to delete these objects.");
  process.exit(0);
}

if (paths.length === 0) {
  console.log("Nothing to delete.");
  process.exit(0);
}

const { error } = await supabase.storage.from(bucket).remove(paths);
if (error) {
  console.error(error.message);
  process.exit(1);
}
console.log(`Deleted ${paths.length} object(s) from ${bucket}.`);
