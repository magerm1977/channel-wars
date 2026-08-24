import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHANNEL_IDENTITIES } from "./channel-identities";

const root = process.cwd();
const initSql = readFileSync(path.join(root, "supabase/migrations/001_init.sql"), "utf8");
const storageSql = readFileSync(path.join(root, "supabase/migrations/002_storage.sql"), "utf8");

function extractIdentitySeed(sql: string): string[] {
  const match = sql.match(/identities text\[\] := array\[([\s\S]*?)\];/);
  if (!match) throw new Error("identity seed array not found");
  return [...match[1].matchAll(/'([^']+)'/g)].map((item) => item[1]);
}

describe("production schema security", () => {
  const identities = extractIdentitySeed(initSql);

  it("seeds exactly 69 identities matching application code", () => {
    expect(identities).toHaveLength(69);
    expect(identities[0]).toBe("THE ORIGINAL");
    expect(identities[41]).toBe("THE ANSWER");
    expect(identities[66]).toBe("SIX SEVEN");
    expect(identities[67]).toBe("ALMOST NICE");
    expect(identities[68]).toBe("NICE");
    Object.entries(CHANNEL_IDENTITIES).forEach(([number, identity]) => {
      expect(identities[Number(number) - 1]).toBe(identity);
    });
  });

  it("does not grant anon or authenticated access to sensitive tables", () => {
    const sensitive = [
      "broadcasters",
      "channels",
      "channel_events",
      "payment_attempts",
      "processed_stripe_events",
      "channel_stats",
      "app_settings",
      "blocked_domains",
      "admin_audit",
    ];
    for (const table of sensitive) {
      expect(initSql).toContain(`revoke all on table ${table} from public, anon, authenticated`);
      expect(initSql).not.toMatch(
        new RegExp(`grant\\s+(select|insert|update|delete|all).*\\bon\\s+${table}\\b[^\\n]*\\b(anon|authenticated)`, "i"),
      );
    }
    expect(initSql).not.toMatch(/create policy "public read /i);
    expect(initSql).toContain("grant select on public_broadcasters, public_channels, public_channel_events to anon, authenticated");
  });

  it("keeps apply_capture and leader refresh off the public execute path", () => {
    expect(initSql).toContain("create or replace function apply_capture(");
    expect(initSql).toContain("perform refresh_network_leader(v_channel.id)");
    expect(initSql).toContain(
      "revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated",
    );
    expect(initSql).toContain(
      "revoke all on function refresh_network_leader(uuid) from public, anon, authenticated",
    );
    expect(initSql).toContain(
      "revoke all on function increment_channel_stat(uuid, bigint, bigint, bigint, bigint) from public, anon, authenticated",
    );
    expect(initSql).toContain(
      "grant execute on function apply_capture(uuid, text, text, text, int) to service_role",
    );
  });

  it("does not expose stripe ids, emails, or payment metadata on public views", () => {
    const views = initSql.slice(initSql.indexOf("create or replace view public_broadcasters"));
    for (const leaked of [
      "verified_email",
      "stripe_customer_id",
      "stripe_payment_intent_id",
      "stripe_checkout_session_id",
      "client_ip",
      "user_agent",
      "channel_version_before",
      "terms_version",
      "metadata",
    ]) {
      expect(views).not.toContain(leaked);
    }
    expect(views).toContain("has_website");
    expect(views).toContain("channel_number");
    expect(views).not.toContain("from channel_stats");
  });

  it("enables RLS on every sensitive table and seeds an empty network", () => {
    for (const table of [
      "broadcasters",
      "channels",
      "channel_events",
      "payment_attempts",
      "processed_stripe_events",
      "channel_stats",
      "app_settings",
      "blocked_domains",
      "admin_audit",
    ]) {
      expect(initSql).toContain(`alter table ${table} enable row level security`);
    }
    expect(initSql).toContain("values (i, identities[i], null, null, 0, 500, 0, 0, false)");
    expect(initSql).not.toMatch(/COACHFRAME|SPARROWLAUNCH|sparrowlaunch|coachframe/i);
  });

  it("locks the logo bucket to safe image types and public read only", () => {
    expect(storageSql).toContain("image/png");
    expect(storageSql).toContain("image/jpeg");
    expect(storageSql).toContain("image/webp");
    expect(storageSql).not.toMatch(/image\/svg/i);
    expect(storageSql).toContain("file_size_limit");
    expect(storageSql).toContain("1000000");
    expect(storageSql).toContain('create policy "public read logos"');
    expect(storageSql).toContain("Intentionally no INSERT/UPDATE/DELETE policies");
    expect(storageSql).not.toMatch(/for insert/i);
    expect(storageSql).not.toMatch(/for update/i);
    expect(storageSql).not.toMatch(/for delete/i);
  });
});
