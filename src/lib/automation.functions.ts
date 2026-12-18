import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { commandSchema, definitionSchema } from './automation';

export const automationOverview=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).handler(async({context})=>{
 const {overview}=await import('./automation.server');return overview(context);
});
export const automationDetail=createServerFn({method:'GET'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid()}).parse(d)).handler(async({context,data})=>{
 const {detail}=await import('./automation.server');return detail(context,data.id);
});
export const automationSaveBank=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid().optional(),name:z.string().trim().min(1).max(100),active:z.boolean()}).parse(d)).handler(async({context,data})=>{
 const {saveBank}=await import('./automation.server');return saveBank(context,data);
});
export const automationSaveEnvironment=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid().optional(),bank_id:z.string().uuid(),name:z.string().trim().min(1).max(100),origins:z.array(z.string().max(300)).min(1).max(20),authorization_ref:z.string().trim().min(10).max(500),active:z.boolean()}).parse(d)).handler(async({context,data})=>{
 const {saveEnvironment}=await import('./automation.server');return saveEnvironment(context,data);
});
export const automationSaveVersion=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({flow_id:z.string().uuid().optional(),environment_id:z.string().uuid(),name:z.string().trim().min(1).max(100),definition:definitionSchema}).parse(d)).handler(async({context,data})=>{
 const {saveVersion}=await import('./automation.server');return saveVersion(context,data);
});
export const automationVersionStatus=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({id:z.string().uuid(),status:z.enum(['approved','disabled'])}).parse(d)).handler(async({context,data})=>{
 const {versionStatus}=await import('./automation.server');return versionStatus(context,data);
});
export const automationCreateRun=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({version_id:z.string().uuid(),reference:z.string().trim().min(1).max(100),input:z.record(z.string().max(1000)),validation:z.boolean(),syntheticConfirmed:z.literal(true)}).parse(d)).handler(async({context,data})=>{
 const {createRun}=await import('./automation.server');return createRun(context,data);
});
export const automationControl=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>commandSchema.parse(d)).handler(async({context,data})=>{
 const {control}=await import('./automation.server');return control(context,data);
});
export const automationSettings=createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator((d:unknown)=>z.object({max_workers:z.number().int().min(1).max(4),retention_days:z.number().int().min(1).max(30),mail_domain:z.string().toLowerCase().regex(/^[a-z0-9][a-z0-9.-]+\.[a-z]{2,}$/).max(150)}).parse(d)).handler(async({context,data})=>{
 const {settings}=await import('./automation.server');return settings(context,data);
});
