// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { EMPLOYMENT_TYPES, getStandardContractTemplate } from "@/lib/contract-templates";
import { loadStandardContractTemplate } from "@/lib/standard-contract";

const sql = readFileSync(new URL("../../supabase/manual-migrations/20261220193000_process_optimization_contracts.sql", import.meta.url), "utf8");
let db: PGlite;
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create table standard_contracts (employment_type text primary key, content text not null, updated_at timestamptz default now(), updated_by uuid);
    create table contracts (id text primary key, generated_content text);
    create table employee_contract_overrides (id text primary key, html_body text);
    insert into standard_contracts (employment_type, content) values ('minijob', 'Alter Minijobtext'), ('teilzeit', 'Alter Teilzeittext'), ('vollzeit', 'Alter Vollzeittext');
    insert into contracts values ('signed', 'Unterschriebener Text');
    insert into employee_contract_overrides values ('individual', 'Individueller Text');`);
  await db.exec(sql);
}, 30000);
afterAll(async () => { await db?.close(); });

describe("Neue Standardverträge beim Deploy", () => {
  for (const type of EMPLOYMENT_TYPES) {
    it(`${type}: gespeicherter Standard und mitgelieferte Vorlage sind identisch`, async () => {
      const result = await db.query<{ content: string }>("select content from standard_contracts where employment_type = $1", [type]);
      expect(result.rows[0]?.content).toBe(getStandardContractTemplate(type));
      const client = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: result.rows[0] }) }) }) }) };
      expect(await loadStandardContractTemplate(client, type)).toBe(getStandardContractTemplate(type));
    });
  }
  it("erneutes Einspielen ändert weder Anzahl noch Änderungszeitpunkt", async () => {
    const before = await db.query("select * from standard_contracts order by employment_type");
    await db.exec(sql);
    const after = await db.query("select * from standard_contracts order by employment_type");
    expect(after.rows).toEqual(before.rows);
    expect(after.rows).toHaveLength(3);
  });
  it("unterschriebene und individuelle Verträge bleiben unverändert", async () => {
    expect((await db.query("select * from contracts")).rows).toEqual([{ id: "signed", generated_content: "Unterschriebener Text" }]);
    expect((await db.query("select * from employee_contract_overrides")).rows).toEqual([{ id: "individual", html_body: "Individueller Text" }]);
  });
});
