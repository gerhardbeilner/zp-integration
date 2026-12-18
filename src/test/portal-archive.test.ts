// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import { visibleInArchive } from "@/lib/archive";
import { legalHref, missingImprintFields } from "@/lib/portal-legal";

const TENANT = "11111111-1111-4111-8111-111111111111";
const LANDING = "22222222-2222-4222-8222-222222222222";
let db: PGlite;
let migration: string;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
    CREATE TYPE public.app_role AS ENUM ('admin', 'user');
    CREATE FUNCTION public.has_role(uuid, public.app_role) RETURNS boolean LANGUAGE sql AS $$
      SELECT current_setting('test.admin', true) = 'yes'
    $$;
    CREATE TABLE public.tenants (id uuid PRIMARY KEY, name text, domain text, domain_aliases text[] DEFAULT '{}', primary_domain text,
      is_active boolean DEFAULT true, company_address text, company_city text, company_ceo_name text, company_email text,
      company_phone text, company_register_court text, company_register_number text, smtp_password text);
    CREATE TABLE public.landing_pages (id uuid PRIMARY KEY, tenant_id uuid REFERENCES public.tenants, is_published boolean DEFAULT true, content text);
    CREATE TABLE public.contract_templates (id integer PRIMARY KEY, tenant_id uuid NOT NULL REFERENCES public.tenants, content text);
    CREATE TABLE public.profiles (id integer PRIMARY KEY, tenant_id uuid REFERENCES public.tenants, full_name text);
    CREATE TABLE public.applications (id integer PRIMARY KEY, tenant_id uuid REFERENCES public.tenants, source_landing_id uuid REFERENCES public.landing_pages);
    CREATE TABLE public.contracts (id integer PRIMARY KEY, tenant_id uuid REFERENCES public.tenants, content text);
    CREATE TABLE public.documents (id integer PRIMARY KEY, tenant_id uuid REFERENCES public.tenants, path text);
  `);
  migration = await readFile(new URL("../../import-reference/supabase/manual-migrations/20261205002000_portal_legal_archive.sql", import.meta.url), "utf8");
  await db.exec(migration);
}, 30_000);
afterAll(async () => { await db?.close(); });
beforeEach(async () => {
  await db.exec(`RESET ROLE; TRUNCATE tenants CASCADE;
    SELECT set_config('test.uid', '${TENANT}', false), set_config('test.admin', 'yes', false);
    INSERT INTO tenants(id,name,domain,company_email,smtp_password) VALUES ('${TENANT}', 'Testfirma', 'firma.test', 'kontakt@firma.test', 'fixture-only');
    INSERT INTO landing_pages(id,tenant_id,content) VALUES ('${LANDING}', '${TENANT}', 'Originalinhalt');
    INSERT INTO contract_templates VALUES (1,'${TENANT}','Originalvorlage');
    INSERT INTO profiles VALUES (1,'${TENANT}','Mitarbeiter');
    INSERT INTO applications VALUES (1,'${TENANT}','${LANDING}');
    INSERT INTO contracts VALUES (1,'${TENANT}','Unterschriebener Vertrag');
    INSERT INTO documents VALUES (1,'${TENANT}','privater/pfad');
  `);
});

async function storedRecords() {
  const tables = ["profiles", "applications", "contracts", "contract_templates", "documents"];
  return Promise.all(tables.map(async (table) => (await db.query(`SELECT * FROM ${table} ORDER BY id`)).rows));
}

describe("Archivieren ohne Datenverlust", () => {
  it("erhält Mitarbeiter, Bewerbungen, unterschriebene Verträge, Vorlagen und Dokumente unverändert", async () => {
    const before = await storedRecords();
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    expect(await storedRecords()).toEqual(before);
    const tenant = await db.query<{ archived_at: string | null; is_active: boolean }>("SELECT archived_at, is_active FROM tenants");
    expect(tenant.rows[0]?.archived_at).toBeTruthy();
    expect(tenant.rows[0]?.is_active).toBe(false);
  });
  it("archiviert Landingpages mit der Firma und behält Inhalt und Herkunftszuordnung", async () => {
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    const page = await db.query<{ tenant_id: string; content: string; is_published: boolean; archived_at: string | null }>("SELECT * FROM landing_pages");
    expect(page.rows[0]).toMatchObject({ tenant_id: TENANT, content: "Originalinhalt", is_published: false });
    expect(page.rows[0]?.archived_at).toBeTruthy();
    expect((await db.query<{ source_landing_id: string }>("SELECT source_landing_id FROM applications")).rows[0]?.source_landing_id).toBe(LANDING);
  });
  it("stellt Firmen und Seiten wieder her, ohne sie automatisch live zu schalten", async () => {
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    await db.query("SELECT set_portal_archive('tenant', $1, false)", [TENANT]);
    await db.query("SELECT set_portal_archive('landing', $1, false)", [LANDING]);
    expect((await db.query("SELECT archived_at, is_active FROM tenants")).rows[0]).toEqual({ archived_at: null, is_active: false });
    expect((await db.query("SELECT archived_at, is_published FROM landing_pages")).rows[0]).toEqual({ archived_at: null, is_published: false });
  });
  it("verbietet das Wiederherstellen einer Seite unter archivierter Firma", async () => {
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    await expect(db.query("SELECT set_portal_archive('landing', $1, false)", [LANDING])).rejects.toThrow("zuerst");
  });
  it("verbietet das Aktivieren archivierter Firmen und Seiten", async () => {
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    await expect(db.exec("UPDATE tenants SET is_active = true")).rejects.toThrow();
    await expect(db.exec("UPDATE landing_pages SET is_published = true")).rejects.toThrow();
  });
  it("verweigert Archivierung für normale Mitarbeiter", async () => {
    await db.exec("SELECT set_config('test.admin', 'no', false)");
    await expect(db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT])).rejects.toThrow("Administrator");
    expect((await db.query("SELECT archived_at FROM tenants")).rows[0]).toEqual({ archived_at: null });
  });
  it("verweigert Archivierung ohne Anmeldung", async () => {
    await db.exec("SELECT set_config('test.uid', '', false)");
    await expect(db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT])).rejects.toThrow("Administrator");
  });
  it("verbietet dem öffentlichen Leser den Aufruf der Archivfunktion", async () => {
    await db.exec("SET ROLE anon");
    await expect(db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT])).rejects.toThrow("permission denied");
    await db.exec("RESET ROLE");
  });
  it("zeigt aktuelle und archivierte Einträge getrennt und verändert keine Zeile", () => {
    const rows = [{ id: "aktuell", archived_at: null }, { id: "alt", archived_at: "2026-12-05T00:20:00Z" }];
    expect(visibleInArchive(rows, false).map((r) => r.id)).toEqual(["aktuell"]);
    expect(visibleInArchive(rows, true).map((r) => r.id)).toEqual(["alt"]);
    expect(rows).toHaveLength(2);
  });
  it("kann die additive Migration erneut ausführen", async () => {
    await db.exec(migration);
    expect(await storedRecords()).toHaveLength(5);
  });
});

describe("Rechtliche Firmeninformationen", () => {
  it("liefert dem öffentlichen Leser nur die Rechtstext-Projektion, niemals SMTP-Zugangsdaten", async () => {
    await db.exec("SET ROLE anon");
    const result = await db.query<{ company: Record<string, unknown> }>("SELECT get_portal_legal('firma.test') AS company");
    expect(result.rows[0]?.company["name"]).toBe("Testfirma");
    expect(result.rows[0]?.company).not.toHaveProperty("smtp_password");
    await expect(db.exec("SELECT smtp_password FROM tenants")).rejects.toThrow("permission denied");
    await db.exec("RESET ROLE");
  });
  it("erhält Rechtstexte archivierter Firmen verfügbar", async () => {
    await db.query("SELECT set_portal_archive('tenant', $1, true)", [TENANT]);
    const result = await db.query<{ company: Record<string, unknown> }>("SELECT get_portal_legal('', $1) AS company", [TENANT]);
    expect(result.rows[0]?.company["id"]).toBe(TENANT);
  });
  it("hält die Firmen-ID in beiden Rechtstextlinks fest", () => {
    expect(legalHref("datenschutz", TENANT)).toBe(`/datenschutz?t=${TENANT}`);
    expect(legalHref("impressum", TENANT)).toBe(`/impressum?t=${TENANT}`);
  });
  it("erkennt fehlende Kontakt-E-Mail und vollständige Impressumsdaten", () => {
    const company = { name: "Testfirma", company_address: "Straße 1", company_ceo_name: "Leitung", company_email: "kontakt@firma.test", company_phone: "030123", company_register_court: "Berlin", company_register_number: "HRB 1" };
    expect(missingImprintFields(company)).toEqual([]);
    expect(missingImprintFields({ ...company, company_email: null })).toEqual(["Kontakt-E-Mail"]);
  });
});