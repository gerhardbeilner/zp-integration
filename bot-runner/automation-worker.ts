// Sandbox worker entry. Never imports or executes legacy employee/bank profiles.
import { createClient } from '@supabase/supabase-js';
import { allowedOrigins } from './security.ts';
import { createEgressProxy } from './egress-proxy.ts';
import { executeJob, Stopped, type Job } from './run-controller.ts';
import { assertTarget } from '../src/lib/automation.ts';
import { pathToFileURL } from 'node:url';

export async function runBrowserJob(job:Job,store:Parameters<typeof executeJob>[3],globalOrigins:string[],local=false){
 if(!local&&process.getuid?.()===0)throw new Error('Browserbetrieb als root ist gesperrt.');
 const origins=allowedOrigins(job.origins,globalOrigins,local);
 const proxy=await createEgressProxy(origins,local);
 const {chromium}=await import('playwright');
 const browser=await chromium.launch({headless:true,chromiumSandbox:!local,proxy:{server:proxy.server,bypass:'<-loopback>'},args:['--disable-quic','--disable-background-networking','--force-webrtc-ip-handling-policy=disable_non_proxied_udp']});
 try{
  const context=await browser.newContext({viewport:{width:1280,height:900},locale:'de-DE',serviceWorkers:'block',acceptDownloads:false,permissions:[]});
  context.setDefaultTimeout(10000);
  await context.route('**/*',async route=>{try {assertTarget(route.request().url(),origins,local);await route.continue();}catch {await route.abort('blockedbyclient');}});
  await context.routeWebSocket('**/*',ws=>ws.close());
  const page=await context.newPage();
  context.on('page',p=>{if(p!==page)void p.close();});
  await executeJob(context,page,job,store,local);
 }finally{await browser.close();await proxy.close();}
}
async function main(){
 if(process.getuid?.()===0)throw new Error('Unprivilegierter Benutzer erforderlich.');
 const env=process.env,url=env['SUPABASE_URL'],key=env['SUPABASE_PUBLISHABLE_KEY'],token=env['AUTOMATION_WORKER_TOKEN'],worker=env['AUTOMATION_WORKER_ID'];
 const origins=(env['AUTOMATION_ALLOWED_ORIGINS']??'').split(',').map(s=>s.trim()).filter(Boolean);
 if(!url||!key||!token||!worker||!origins.length)throw new Error('Worker-Konfiguration unvollständig. Keine Zieladresse ist standardmäßig freigegeben.');
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{headers:{Authorization:`Bearer ${token}`}}});
 const rpc=async(name:string,args:any)=>{const r=await db.rpc(name,args);if(r.error)throw new Error('Worker-RPC fehlgeschlagen.');return r.data;};
 let stopping=false;process.on('SIGTERM',()=>{stopping=true;});process.on('SIGINT',()=>{stopping=true;});
 while(!stopping){
  const job=await rpc('automation_claim',{_worker:worker}) as Job|null;
  if(job){
   const report=async(patch:any,event?:string,command?:string)=>{await rpc('automation_report',{_run:job.id,_lease:job.lease_id,_patch:patch,_event:event??null,_command:command??null});};
   let deadline=false;const expiry=setTimeout(()=>{deadline=true;},Math.min(Number(env['AUTOMATION_RUN_TIMEOUT_MS']??900000),3600000));
   try{await runBrowserJob(job,{
    tick:async()=>{if(stopping||deadline)throw new Stopped('Dienst beendet oder Laufzeit überschritten.');return rpc('automation_tick',{_run:job.id,_lease:job.lease_id});},report,
    screenshot:async(buffer)=>{const path=`${job.id}/${job.lease_id}/${crypto.randomUUID()}.png`;const r=await db.storage.from('automation-artifacts').upload(path,buffer,{contentType:'image/png'});if(r.error)throw new Error('Screenshot konnte nicht geschützt gespeichert werden.');return path;},
    mail:async(mailbox,since,expected)=>{
     const base=env['AUTOMATION_MAILPIT_URL'];if(!base)throw new Error('Testmail ist nicht konfiguriert.');
     // Operator-owned service address, not controlled by profiles. Redirects forbidden, response bounded.
     const u=new URL('/api/v1/search',base);u.searchParams.set('query',`to:${mailbox}`);u.searchParams.set('limit','50');
     const headers=new Headers();if(env['AUTOMATION_MAILPIT_TOKEN'])headers.set('Authorization',`Bearer ${env['AUTOMATION_MAILPIT_TOKEN']}`);
     const response=await fetch(u,{headers,redirect:'error',signal:AbortSignal.timeout(5000)});
     if(!response.ok)throw new Error('Testmail nicht erreichbar.');
     const reader=response.body?.getReader();let text='';if(!reader)return false;const decoder=new TextDecoder();
     for(;;){const {done,value}=await reader.read();if(done)break;text+=decoder.decode(value,{stream:true});if(text.length>500000){await reader.cancel();throw new Error('Testmail-Antwort zu groß.');}}
     const data=JSON.parse(text);return (Array.isArray(data.messages)?data.messages:[]).some((m:any)=>Array.isArray(m.To)&&m.To.some((t:any)=>String(t.Address).toLowerCase()===mailbox.toLowerCase())&&Date.parse(m.Created)>=Date.parse(since)&&String(m.Subject??'').includes(expected));
    },
   },origins);}catch(e){if(!(e instanceof Stopped))console.error('Sandbox-Lauf kontrolliert beendet.');await report({status:'failed',manual:false,last_error:'Worker beendet, Ziel blockiert oder Sitzung nicht mehr verfügbar. Kein automatischer Neustart.'},'Sitzung geschlossen.').catch(()=>{});}finally{clearTimeout(expiry);}
  } else await new Promise(r=>setTimeout(r,2000));
 }
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(()=>{console.error('Automation-Worker gestoppt. Konfiguration, Datenbankfreigabe und Netzwerk prüfen.');process.exitCode=1;});
