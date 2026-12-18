import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { buildSupportHref } from '@/lib/whatsapp-support';
async function requireAdmin(ctx:{supabase:any;userId:string}){const {data,error}=await ctx.supabase.from('user_roles').select('role').eq('user_id',ctx.userId).eq('role','admin').maybeSingle();if(error||!data)throw new Error('Nicht autorisiert');}
export type TenantSupport={id:string;name:string;whatsapp_number:string|null;whatsapp_enabled:boolean|null;whatsapp_greeting:string|null};
export const listTenantSupport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
  await requireAdmin(context);const {data,error}=await (context.supabase as any).from('tenants').select('id,name,whatsapp_number,whatsapp_enabled,whatsapp_greeting').is('archived_at',null).order('name');if(error)throw new Error('Firmen-Support konnte nicht geladen werden. Bitte die neue Migration prüfen.');return (data??[]) as TenantSupport[];
});
export const saveTenantSupport=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((i:unknown)=>z.object({id:z.string().uuid(),number:z.string().max(254),greeting:z.string().max(500),enabled:z.boolean()}).parse(i)).handler(async({data,context})=>{
  await requireAdmin(context);if(data.enabled&&!buildSupportHref(data.number,data.greeting))throw new Error('Bitte eine gültige WhatsApp-Nummer oder einen WhatsApp-Link eingeben.');
  const {error}=await (context.supabase as any).from('tenants').update({whatsapp_number:data.number.trim()||null,whatsapp_enabled:data.enabled,whatsapp_greeting:data.greeting.trim()||null}).eq('id',data.id);if(error)throw new Error('Support konnte nicht gespeichert werden.');
  return {ok:true};
});
