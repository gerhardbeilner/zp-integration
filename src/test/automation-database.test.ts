// @vitest-environment node
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {beforeAll,afterAll,beforeEach,describe,it,expect} from 'vitest';
let db:PGlite;
const worker='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
let version:string,run:string;
beforeAll(async()=>{
 db=new PGlite();await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE authenticator;CREATE ROLE service_role;CREATE SCHEMA auth;CREATE SCHEMA storage;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('test.uid',true),'')::uuid $$;
 CREATE TYPE public.app_role AS ENUM('admin','user');
 CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.admin',true)='yes' $$;
 CREATE TABLE storage.buckets(id text PRIMARY KEY,name text,public boolean);CREATE TABLE storage.objects(id uuid,name text,bucket_id text);ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;GRANT USAGE ON SCHEMA public,auth,storage TO authenticated,anon;
 `);
 // Inspect the actual local fixture schema before applying the staged migration.
 const inspected=await db.query(`SELECT table_name FROM information_schema.tables WHERE table_schema='storage'`);expect(inspected.rows.length).toBe(2);
 await db.exec(await readFile(new URL('../../import-reference/supabase/manual-migrations/20261216000000_sandbox_automation.sql',import.meta.url),'utf8'));
},30000);
afterAll(async()=>{await db?.close();});
beforeEach(async()=>{
 await db.exec(`RESET ROLE;TRUNCATE automation_commands,automation_events,automation_workers,automation_runs,automation_versions,automation_environments,automation_banks CASCADE;SELECT set_config('test.uid','${worker}',false),set_config('test.admin','yes',false);UPDATE automation_settings SET max_workers=2;`);
 const b=await db.query<{id:string}>(`INSERT INTO automation_banks(name) VALUES('Lokale Testbank') RETURNING id`);
 const e=await db.query<{id:string}>(`INSERT INTO automation_environments(bank_id,name,origins,authorization_ref) VALUES($1,'Sandbox','["https://sandbox.example.test"]','Lokale Testfreigabe')RETURNING id`,[b.rows[0]!.id]);
 const v=await db.query<{id:string}>(`SELECT automation_save_version(gen_random_uuid(),$1,'Ablauf','{"fields":[],"steps":[]}', $2) id`,[e.rows[0]!.id,worker]);version=v.rows[0]!.id;
 const r=await db.query<{id:string}>(`INSERT INTO automation_runs(version_id,reference,mailbox,synthetic_confirmed,validation,total_steps,created_by,expires_at) VALUES($1,'TEST-1','run-1@tests.invalid',true,true,3,$2,now()+interval '7 days') RETURNING id`,[version,worker]);run=r.rows[0]!.id;
});
async function control(action:string){return db.query(`SELECT automation_control($1,$2,'','',$3)`,[run,action,worker]);}
async function claim(id=worker){const r=await db.query<{job:any}>(`SELECT automation_claim($1) job`,[id]);return r.rows[0]!.job;}
async function report(lease:string,patch:any){return db.query(`SELECT automation_report($1,$2,$3,NULL,NULL)`,[run,lease,JSON.stringify(patch)]);}
describe('Sandbox SQL: Versionen, Queue, Berechtigungen und Fencing',()=>{
 it('schreibt Änderungen ausschließlich in eine neue Version',async()=>{
  await expect(db.query(`UPDATE automation_versions SET definition='{}' WHERE id=$1`,[version])).rejects.toThrow('immutable');
  const created=await db.query<{id:string}>(`SELECT automation_save_version((SELECT flow_id FROM automation_versions WHERE id=$1),(SELECT environment_id FROM automation_versions WHERE id=$1),'Neu','{}',$2) id`,[version,worker]);const r=await db.query<{version:number}>(`SELECT version FROM automation_versions WHERE id=$1`,[created.rows[0]!.id]);expect(r.rows[0]!.version).toBe(2);
 });
 it('lässt normale Aufträge nur mit freigegebenem Ablauf zu',async()=>{
  await db.query(`UPDATE automation_runs SET validation=false WHERE id=$1`,[run]);await expect(control('queue')).rejects.toThrow('eligible');
  await db.query(`UPDATE automation_versions SET status='approved' WHERE id=$1`,[version]);await control('queue');expect((await claim()).id).toBe(run);
 });
 it('übernimmt einen Auftrag nur einmal und weist falsche Worker ab',async()=>{
  await control('queue');expect((await claim()).id).toBe(run);expect(await claim()).toBe(null);
  await expect(claim(other)).rejects.toThrow('identity');
 });
 it('begrenzt die globale Parallelität',async()=>{
  await db.exec('UPDATE automation_settings SET max_workers=1');await control('queue');await claim();
  await db.query(`INSERT INTO automation_runs(version_id,reference,mailbox,synthetic_confirmed,validation,total_steps,created_by,expires_at,status)VALUES($1,'TEST-2','run-2@tests.invalid',true,true,3,$2,now()+interval '7 days','queued')`,[version,worker]);
  await db.query(`SELECT set_config('test.uid',$1,false)`,[other]);expect(await claim(other)).toBe(null);
 });
 it('Abbruch gewinnt gegen spätere Worker-Meldungen und löscht Eingabewerte',async()=>{
  await control('queue');const job=await claim();await control('cancel');await report(job.lease_id,{status:'succeeded'});
  const r=await db.query<{status:string;input_data:any}>(`SELECT status,input_data FROM automation_runs WHERE id=$1`,[run]);expect(r.rows[0]).toEqual({status:'cancelled',input_data:{}});
 });
 it('markiert nur erfolgreiche Validierungsläufe als getestet',async()=>{
  await control('queue');const job=await claim();await report(job.lease_id,{status:'succeeded',current_step:3});const r=await db.query<{status:string}>(`SELECT status FROM automation_versions WHERE id=$1`,[version]);expect(r.rows[0]!.status).toBe('tested');
 });
 it('alte Lease wird abgelehnt; abgelaufene Sitzung wird nicht erneut ausgeführt',async()=>{
  await control('queue');const job=await claim();await expect(report(crypto.randomUUID(),{status:'succeeded'})).rejects.toThrow('Lease');
  await db.query(`UPDATE automation_runs SET heartbeat_at=now()-interval '31 seconds' WHERE id=$1`,[run]);await expect(report(job.lease_id,{status:'succeeded'})).rejects.toThrow('Lease');expect(await claim()).toBe(null);
  const r=await db.query<{status:string}>(`SELECT status FROM automation_runs WHERE id=$1`,[run]);expect(r.rows[0]!.status).toBe('failed');
 });
 it('manuelle Aktionen erst nach bestätigter Übernahme; keine doppelten Befehle',async()=>{
  await control('queue');const job=await claim();await expect(control('click')).rejects.toThrow('Control');await control('takeover');await expect(control('takeover')).rejects.toThrow('Previous');
  const r=await db.query<{tick:any}>(`SELECT automation_tick($1,$2) tick`,[run,job.lease_id]);expect(r.rows[0]!.tick.command.action).toBe('takeover');
  await db.query(`SELECT automation_report($1,$2,'{"status":"paused","manual":true}',NULL,$3)`,[run,job.lease_id,r.rows[0]!.tick.command.id]);await control('click');
 });
 it('deaktivierte Testumgebung beendet eine laufende Sitzung',async()=>{
  await control('queue');const job=await claim();await db.exec('UPDATE automation_environments SET active=false');const t=await db.query<{t:any}>(`SELECT automation_tick($1,$2) t`,[run,job.lease_id]);expect(t.rows[0]!.t.status).toBe('cancelled');
 });
 it('Nicht-Admins sehen keine Daten; Worker haben keine direkten Tabellenrechte',async()=>{
  await db.exec(`SELECT set_config('test.admin','no',false);SET ROLE authenticated;`);expect((await db.query('SELECT * FROM automation_runs')).rows).toHaveLength(0);
  await expect(db.query(`INSERT INTO automation_banks(name)VALUES('Nicht erlaubt')`)).rejects.toThrow('permission');
  await expect(db.query(`SELECT automation_claim('${worker}')`)).rejects.toThrow('permission');
  await db.exec('RESET ROLE;SET ROLE automation_worker');await expect(db.query('SELECT * FROM automation_runs')).rejects.toThrow('permission');
 });
});
