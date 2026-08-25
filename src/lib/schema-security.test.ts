import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CHANNEL_IDENTITIES } from "./channel-identities";

const root = process.cwd();
const initSql = readFileSync(path.join(root, "supabase/migrations/001_init.sql"), "utf8");
const storageSql = readFileSync(path.join(root, "supabase/migrations/002_storage.sql"), "utf8");
const invokerSql = readFileSync(
  path.join(root, "supabase/migrations/003_security_invoker_views.sql"),
  "utf8",
);
const occupancySql = readFileSync(
  path.join(root, "supabase/migrations/004_occupancy_visits.sql"),
  "utf8",
);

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

  it("switches public views to security_invoker without table-wide SELECT", () => {
    expect(invokerSql).toContain("with (security_invoker = true)");
    expect(invokerSql).not.toMatch(/security_invoker\s*=\s*false/);
    expect(invokerSql.match(/security_invoker = true/g)?.length).toBe(3);

    expect(invokerSql).toContain("grant select (");
    expect(invokerSql).not.toMatch(/grant\s+select\s+on\s+(broadcasters|channels|channel_events)\s+to/i);
    expect(invokerSql).not.toMatch(/grant\s+(insert|update|delete|all)\s+on\s+(broadcasters|channels|channel_events)/i);

    const grantBlocks = [...invokerSql.matchAll(/grant select \([\s\S]*?\) on \w+ to anon, authenticated;/gi)].map(
      (match) => match[0],
    );
    expect(grantBlocks.length).toBe(3);
    const granted = grantBlocks.join("\n").toLowerCase();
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
      expect(granted).not.toContain(leaked);
    }

    expect(invokerSql).toMatch(/for select/i);
    expect(invokerSql).not.toMatch(/for insert/i);
    expect(invokerSql).not.toMatch(/for update/i);
    expect(invokerSql).not.toMatch(/for delete/i);

    expect(invokerSql).toContain(
      "revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated",
    );
    expect(invokerSql).toContain("revoke all on table payment_attempts from public, anon, authenticated");
    expect(invokerSql).toContain("revoke all on table app_settings from public, anon, authenticated");
    expect(invokerSql).toContain("grant select on public_broadcasters, public_channels, public_channel_events to anon, authenticated");
  });

  it("documents anon probes that must succeed and fail", () => {
    const probes = readFileSync(path.join(root, "supabase/verify_anon.sql"), "utf8");
    expect(probes).toContain("select count(*) from public_channels");
    expect(probes).toContain("select count(*) from public_broadcasters");
    expect(probes).toContain("select count(*) from public_channel_events");
    expect(probes).toContain("select verified_email from broadcasters");
    expect(probes).toContain("select stripe_customer_id from broadcasters");
    expect(probes).toContain("select stripe_payment_intent_id");
    expect(probes).toContain("select * from payment_attempts");
    expect(probes).toContain("select client_ip, user_agent from payment_attempts");
    expect(probes).toContain("update channels set owner_broadcaster_id");
    expect(probes).toContain("update channels set next_capture_price_cents");
    expect(probes).toContain("update channels set original_broadcaster_id");
    expect(probes).toContain("insert into channel_events");
    expect(probes).toContain("select apply_capture(");
    expect(probes).toContain("update app_settings");
    expect(probes).toContain("select * from channel_occupancy_stats");
  });

  it("keeps occupancy visit totals private and service-role only", () => {
    expect(occupancySql).toContain("create table if not exists channel_occupancy_stats");
    expect(occupancySql).toContain("alter table channel_occupancy_stats enable row level security");
    expect(occupancySql).toContain(
      "revoke all on table channel_occupancy_stats from public, anon, authenticated",
    );
    expect(occupancySql).toContain(
      "revoke all on function increment_occupancy_visit(uuid, bigint, bigint) from public, anon, authenticated",
    );
    expect(occupancySql).toContain(
      "grant execute on function increment_occupancy_visit(uuid, bigint, bigint) to service_role",
    );
    expect(occupancySql).not.toMatch(
      /grant\s+(select|insert|update|delete|all).*channel_occupancy_stats[^;]*\b(anon|authenticated)/i,
    );
    expect(occupancySql).not.toMatch(/create\s+view\s+public_.*occupancy/i);
    expect(occupancySql).toContain("after update of owner_broadcaster_id on channels");
  });

  it("adds held_since without rewriting applied migrations", () => {
    const holdingSql = readFileSync(
      path.join(root, "supabase/migrations/005_channel_holding_timestamps.sql"),
      "utf8",
    );
    expect(holdingSql).toContain("add column if not exists held_since timestamptz");
    expect(holdingSql).toContain("held_since = now()");
    expect(holdingSql).toContain(
      "revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated",
    );
    expect(holdingSql).not.toContain("drop table");
  });

  it("records Stripe events only after the payment attempt exists", () => {
    const webhookSql = readFileSync(
      path.join(root, "supabase/migrations/006_webhook_capture_reliability.sql"),
      "utf8",
    );
    expect(webhookSql).toContain("add column if not exists stripe_refund_id text");
    const attemptLookup = webhookSql.indexOf(
      "select * into v_attempt from payment_attempts where id = p_attempt_id for update",
    );
    const eventInsert = webhookSql.indexOf("insert into processed_stripe_events (id, type)");
    const missingReturn = webhookSql.indexOf("return jsonb_build_object('status', 'missing_attempt')");
    expect(attemptLookup).toBeGreaterThan(-1);
    expect(eventInsert).toBeGreaterThan(attemptLookup);
    expect(missingReturn).toBeGreaterThan(attemptLookup);
    expect(missingReturn).toBeLessThan(eventInsert);
    expect(webhookSql).toContain(
      "revoke all on function apply_capture(uuid, text, text, text, int) from public, anon, authenticated",
    );
    expect(webhookSql).toContain(
      "grant execute on function apply_capture(uuid, text, text, text, int) to service_role",
    );
    expect(webhookSql).not.toContain("drop table");
  });
});
