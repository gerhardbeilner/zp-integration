// @vitest-environment node
import { beforeAll, afterAll, beforeEach, describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
let db:PGlite;
beforeAll(async()=>{
  db=new PGlite();
  await db.exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA auth;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT '11111111-1111-4111-8111-111111111111'::uuid $$;
    CREATE TYPE public.app_role AS ENUM('admin','caller');
    CREATE FUNCTION public.has_role(uuid,public.app_role) RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('test.admin',true)='yes' $$;
    CREATE TABLE tenants(id uuid PRIMARY KEY,name text,whatsapp_number text,is_active boolean,archived_at timestamptz);
    CREATE TABLE applications(id uuid PRIMARY KEY,full_name text);CREATE TABLE profiles(id uuid PRIMARY KEY,full_name text);
    CREATE TABLE mail_thread_folders(peer_email text,kind text,folder_id uuid);
    CREATE TABLE lead_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),peer_email text,from_email text,to_email text,direction text,
      application_id uuid,profile_id uuid,tenant_id uuid,subject text,body_text text,kind text,created_at timestamptz DEFAULT now(),opened_at timestamptz);
  `);
  await db.exec(await readFile(new URL('../../import-reference/supabase/manual-migrations/20261215080000_portal_mailbox.sql',import.meta.url),'utf8'));
},30000);
afterAll(async()=>{await db?.close();});
beforeEach(async()=>{await db.exec(`TRUNCATE lead_messages,mail_thread_state,mail_thread_folders,tenants;
 SELECT set_config('test.admin','yes',false);
 INSERT INTO lead_messages(peer_email,from_email,to_email,direction,subject,body_text,kind,created_at)
 VALUES('anna@example.test','anna@example.test','firma@example.test','in','Ausweis','Wo hochladen?','employee','2026-01-01'),
 ('anna@example.test','firma@example.test','anna@example.test','out','Antwort','Im Portal','employee','2026-01-02');`);});
async function action(action:string,trash=false){return db.query(`SELECT portal_mail_action(ARRAY['anna@example.test'],$1,$2)`,[action,trash]);}
async function page(filter='received',q='',offset=0){const r=await db.query<{result:any}>(`SELECT portal_mail_threads($1,$2,$3,NULL) result`,[filter,q,offset]);return r.rows[0]!.result;}
describe('Postfach-Migration und echte SQL-Aktionen',()=>{
 it('zeigt Posteingang und Gesendet mit passendem Betreff',async()=>{expect((await page()).threads).toHaveLength(1);expect((await page('sent')).threads[0].subject).toBe('Antwort');expect((await page('sent')).unreadTotal).toBe(1);});
 it('verschiebt reversibel und schützt neue Eingänge vor endgültigem Löschen',async()=>{
   await action('trash');expect((await page()).threads).toHaveLength(0);expect((await page('trash')).threads).toHaveLength(1);expect((await page('trash')).unreadTotal).toBe(0);
   await action('restore',true);expect((await page()).threads).toHaveLength(1);
   await action('trash');await db.exec(`INSERT INTO lead_messages(peer_email,direction,subject)VALUES('anna@example.test','in','Neu');`);
   await action('delete',true);expect((await page()).threads[0].subject).toBe('Neu');expect((await page('trash')).total).toBe(0);
 });
 it('trennt gelesen von Antworten und erkennt neue Eingänge',async()=>{
   expect((await page()).threads[0].unread).toBe(1);await action('read');expect((await page()).threads[0].unread).toBe(0);
   await db.exec(`INSERT INTO lead_messages(peer_email,direction,created_at)VALUES('anna@example.test','in','2100-01-01');`);
   expect((await page()).threads[0].unread).toBe(1);await action('unread');expect((await page()).threads[0].unread).toBe(2);
 });
 it('findet Nachrichteninhalt und begrenzt die Liste auf 50 Unterhaltungen',async()=>{
   expect((await page('all','hochladen')).total).toBe(1);expect((await page('all','nicht vorhanden')).total).toBe(0);
   await db.exec(`INSERT INTO lead_messages(peer_email,direction)SELECT 'person'||n||'@example.test','in' FROM generate_series(1,60)n;`);
   expect((await page()).threads).toHaveLength(50);expect((await page('received','',50)).threads).toHaveLength(11);
 });
 it('weist Nicht-Admins und ungültige Papierkorb-Aktionen ab',async()=>{
   await expect(action('delete')).rejects.toThrow('Ungültige Aktion');await db.exec(`SELECT set_config('test.admin','no',false)`);
   await expect(page()).rejects.toThrow('Nicht autorisiert');await expect(action('trash')).rejects.toThrow('Nicht autorisiert');
 });
});
