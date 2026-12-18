import { normalizeOrigin, validateDefinition, validateInputs, commandSchema, type Definition, type Overview, type AutomationRun, type AutomationEvent } from './automation';
import type { z } from 'zod';
type Ctx={supabase:any;userId:string};
async function admin(ctx:Ctx){
 const {data,error}=await ctx.supabase.rpc('has_role',{_user_id:ctx.userId,_role:'admin'});
 if(error||data!==true) throw new Error('Nur für Administratoren.');
 const {supabaseAdmin}=await import('@/integrations/supabase/client.server');return supabaseAdmin as any;
}
function checked<T=any>(r:{data:T;error:any}):T{if(r.error) throw new Error('Automation konnte nicht geladen oder gespeichert werden. Schema und Serverprotokoll prüfen.');return r.data;}
export async function overview(ctx:Ctx):Promise<Overview&{setupRequired?:boolean;settings:any}>{
 const db=await admin(ctx);
 const probe=await db.from('automation_banks').select('id,name,active').order('name').limit(100);
 if(probe.error){if(['42P01','PGRST205'].includes(probe.error.code))return {banks:[],environments:[],versions:[],runs:[],workers:[],settings:null,setupRequired:true};checked(probe);}
 const [env,ver,runs,workers,config]=await Promise.all([
  db.from('automation_environments').select('id,bank_id,name,origins,authorization_ref,active').limit(200),
  db.from('automation_versions').select('id,flow_id,environment_id,name,version,status,definition').order('created_at',{ascending:false}).limit(150),
  db.from('automation_runs').select('id,version_id,reference,mailbox,status,validation,current_step,total_steps,worker_id,heartbeat_at,last_error,created_at,manual,expires_at').order('created_at',{ascending:false}).limit(50),
  db.from('automation_workers').select('id,heartbeat_at,active_run').order('heartbeat_at',{ascending:false}).limit(10),
  db.from('automation_settings').select('max_workers,retention_days,mail_domain').single(),
 ]);
 return {banks:checked(probe),environments:checked(env),versions:checked(ver),runs:checked(runs),workers:checked(workers),settings:checked(config)};
}
export async function detail(ctx:Ctx,id:string):Promise<{run:AutomationRun;events:AutomationEvent[];screenshot:string|null;commands:any[]}>{
 const db=await admin(ctx);
 const run=checked<any>(await db.from('automation_runs').select('id,version_id,reference,mailbox,status,validation,current_step,total_steps,worker_id,heartbeat_at,last_error,created_at,manual,expires_at,screenshot_path').eq('id',id).single());
 const [events,commands]=await Promise.all([db.from('automation_events').select('id,run_id,kind,message,created_at').eq('run_id',id).order('id',{ascending:false}).limit(100),db.from('automation_commands').select('id,action,status,created_at').eq('run_id',id).order('created_at',{ascending:false}).limit(10)]);
 let screenshot:string|null=null;
 if(run.screenshot_path&&Date.parse(run.expires_at)>Date.now()) {const signed=await db.storage.from('automation-artifacts').createSignedUrl(run.screenshot_path,60);if(!signed.error)screenshot=signed.data?.signedUrl??null;}
 const {screenshot_path,...safe}=run;return {run:safe,events:checked(events),screenshot,commands:checked(commands)};
}
export async function saveBank(ctx:Ctx,d:{id?:string;name:string;active:boolean}){
 const db=await admin(ctx);const {id,...row}=d;checked(id?await db.from('automation_banks').update(row).eq('id',id):await db.from('automation_banks').insert(row));return {ok:true};
}
export async function saveEnvironment(ctx:Ctx,d:{id?:string;bank_id:string;name:string;origins:string[];authorization_ref:string;active:boolean}){
 const db=await admin(ctx);const {id,...row}=d;row.origins=[...new Set(d.origins.map(o=>normalizeOrigin(o)))];
 if(id){const old=checked<any>(await db.from('automation_environments').select('bank_id,origins').eq('id',id).single());if(old.bank_id!==row.bank_id||JSON.stringify(old.origins)!==JSON.stringify(row.origins)) throw new Error('Für andere Ziele eine neue Testumgebung anlegen.');}
 checked(id?await db.from('automation_environments').update(row).eq('id',id):await db.from('automation_environments').insert(row));return {ok:true};
}
export async function saveVersion(ctx:Ctx,d:{flow_id?:string;environment_id:string;name:string;definition:Definition}){
 const db=await admin(ctx);const env=checked<any>(await db.from('automation_environments').select('origins').eq('id',d.environment_id).single());
 const definition=validateDefinition(d.definition,env.origins);
 const id=checked(await db.rpc('automation_save_version',{_flow:d.flow_id??crypto.randomUUID(),_environment:d.environment_id,_name:d.name,_definition:definition,_actor:ctx.userId}));return {id:String(id)};
}
export async function versionStatus(ctx:Ctx,d:{id:string;status:'approved'|'disabled'}){
 const db=await admin(ctx);
 const v=checked<any>(await db.from('automation_versions').select('status').eq('id',d.id).single());
 if(d.status==='approved'&&v.status!=='tested')throw new Error('Vor der Freigabe muss genau diese Version einen erfolgreichen Validierungslauf haben.');
 const row=checked<any[]>(await db.from('automation_versions').update({status:d.status}).eq('id',d.id).eq('status',v.status).select('id'));
 if(!row.length)throw new Error('Die Version wurde zwischenzeitlich geändert.');return {ok:true};
}
export async function createRun(ctx:Ctx,d:{version_id:string;reference:string;input:Record<string,string>;validation:boolean;syntheticConfirmed:true}){
 const db=await admin(ctx);
 const v=checked<any>(await db.from('automation_versions').select('id,definition,environment_id,status').eq('id',d.version_id).single());
 if(v.status==='disabled'||(!d.validation&&v.status!=='approved'))throw new Error('Der Ablauf ist nicht freigegeben.');
 const env=checked<any>(await db.from('automation_environments').select('origins,active,bank_id').eq('id',v.environment_id).single());
 const bank=checked<any>(await db.from('automation_banks').select('active').eq('id',env.bank_id).single());
 if(!env.active||!bank.active)throw new Error('Testumgebung ist deaktiviert.');
 const config=checked<any>(await db.from('automation_settings').select('mail_domain,retention_days').single());
 const id=crypto.randomUUID(),mailbox=`run-${id}@${config.mail_domain}`;
 const def=validateDefinition(v.definition,env.origins);const input={...d.input};for(const f of def.fields)if(f.type==='email')input[f.key]=mailbox;
 const validated=validateInputs(def,input);
 checked(await db.from('automation_runs').insert({id,version_id:v.id,reference:d.reference,mailbox,input_data:validated,synthetic_confirmed:true,validation:d.validation,total_steps:def.steps.length,created_by:ctx.userId,expires_at:new Date(Date.now()+config.retention_days*86400000).toISOString()}));return {id,mailbox};
}
export async function control(ctx:Ctx,d:z.infer<typeof commandSchema>){
 const db=await admin(ctx);
 if(['click','fill','check','select'].includes(d.action)){
  const r=checked<any>(await db.from('automation_runs').select('version_id').eq('id',d.runId).single());
  const v=checked<any>(await db.from('automation_versions').select('definition').eq('id',r.version_id).single());
  // Manual actions may only repeat actions already reviewed in this immutable version.
  const step=(v.definition as Definition).steps.find(s=>s.action===d.action&&s.selector===d.selector);
  if(!step)throw new Error('Manuelle Aktion gehört nicht zum freigegebenen Ablauf.');
  if(d.action==='fill'&&!(v.definition as Definition).fields.some(f=>step.value.includes(`{{${f.key}}}`)))throw new Error('Nur definierte Testfelder dürfen korrigiert werden.');
 }
 checked(await db.rpc('automation_control',{_run:d.runId,_action:d.action,_selector:d.selector,_value:d.value,_actor:ctx.userId}));return {ok:true};
}
export async function settings(ctx:Ctx,d:{max_workers:number;retention_days:number;mail_domain:string}){const db=await admin(ctx);checked(await db.from('automation_settings').update(d).eq('id',true));return {ok:true};}
