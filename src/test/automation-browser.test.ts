// @vitest-environment node
import http from 'node:http';
import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {runBrowserJob} from '../../bot-runner/automation-worker';
import type {Command,Job,Store} from '../../bot-runner/run-controller';
import type {Definition,RunStatus} from '@/lib/automation';
let server:http.Server,origin='';let hits=0,forbiddenHits=0;
beforeAll(async()=>{
 server=http.createServer((req,res)=>{
  hits++;if(req.url==='/secret'){forbiddenHits++;res.end('forbidden');return;}
  res.setHeader('content-type','text/html; charset=utf-8');
  if(req.url==='/security'){res.end('<h1>Sicherheitsüberprüfung</h1><p>CAPTCHA</p>');return;}
  res.end(`<!doctype html><title>Lokale Testbank</title><label>Vorname <input id="first"></label><button id="send" type="button">Test absenden</button><div id="result"></div><script>
   let cookie=document.cookie;document.cookie='sandbox_session='+Math.random()+'; SameSite=Strict';
   document.querySelector('#send').onclick=()=>{document.querySelector('#result').textContent='Erfolg: '+document.querySelector('#first').value};
   fetch('http://127.0.0.2:9/secret').catch(()=>{});fetch('http://localhost:1/blocked').catch(()=>{});
  </script>`);
 });
 await new Promise<void>(r=>server.listen(0,'127.0.0.1',()=>r()));const a=server.address();if(!a||typeof a==='string')throw new Error('no fixture');origin=`http://127.0.0.1:${a.port}`;
});
afterAll(async()=>{await new Promise<void>(r=>server.close(()=>r()));});
function definition(path='/'):Definition{return {fields:[{key:'first_name',label:'Vorname',type:'text',required:true,options:[]}],steps:[
 {action:'goto',label:'Lokale Testseite öffnen',selector:'',value:origin+path,expectedUrl:''},
 {action:'fill',label:'Vorname eintragen',selector:'#first',value:'{{first_name}}',expectedUrl:origin+path},
 {action:'click',label:'Test absenden',selector:'#send',value:'',expectedUrl:origin+path},
 {action:'expect',label:'Ergebnis prüfen',selector:'#result',value:'Erfolg: Synthetica',expectedUrl:''},
],expectedResult:'Lokale Bestätigung sichtbar'};}
function harness(commandsAt:Record<string,Omit<Command,'id'>[]>,cancelAt=''){
 const events:string[]=[],patches:any[]=[],shots:Buffer[]=[];let status:RunStatus='running',cancelled=false,n=0;const queue:Command[]=[];
 const add=(key:string)=>{for(const c of commandsAt[key]??[])queue.push({id:`c${++n}`,...c});delete commandsAt[key];};
 const store:Store={
  tick:async()=>{if(cancelled)return {status:'cancelled'};return {status,command:queue.shift()??null};},
  report:async(p,event)=>{patches.push(p);if(typeof p['status']==='string')status=p['status'] as RunStatus;if(event){events.push(event);for(const k of Object.keys(commandsAt))if(event.includes(k))add(k);if(cancelAt&&event.includes(cancelAt))cancelled=true;}},
  screenshot:async b=>{shots.push(b);return `run/lease/${shots.length}.png`;},mail:async()=>true,
 };
 return {store,events,patches,shots};
}
const job=(def=definition()):Job=>({id:'11111111-1111-4111-8111-111111111111',lease_id:'22222222-2222-4222-8222-222222222222',mailbox:'run@test.invalid',created_at:new Date().toISOString(),input_data:{first_name:'Synthetica'},origins:[origin],definition:def});
describe('Lokaler isolierter Browserlauf',()=>{
 it('übernimmt dieselbe Sitzung, stoppt den Bot und setzt nach Zustandsprüfung fort',async()=>{
  const h=harness({'Schritt 1/4':[{action:'takeover',selector:'',value:''}],'Manuelle Übernahme':[{action:'fill',selector:'#first',value:'Synthetica'}],'manuelle Aktion ausgeführt':[{action:'resume',selector:'',value:''}],'Freigabe erforderlich':[{action:'approve',selector:'',value:''}]});
  await runBrowserJob(job(),h.store,[origin],true);
  expect(h.events).toContain('Manuelle Übernahme derselben Sitzung bestätigt.');expect(h.events.at(-1)).toContain('Test abgeschlossen');
  // One page request means takeover/resume used the same page/context; no new session opened.
  expect(hits).toBe(1);expect(forbiddenHits).toBe(0);expect(h.shots.length).toBeGreaterThan(3);expect(JSON.stringify(h.events)).not.toContain('Synthetica');
 },30000);
 it('pausiert bei fehlendem Feld, ohne alternative Aktion zu probieren',async()=>{
  const d=definition();d.steps[1]!.selector='#missing';const before=hits;const h=harness({},'Schritt 2 pausiert');
  await expect(runBrowserJob(job(d),h.store,[origin],true)).rejects.toThrow();expect(h.patches.some(p=>p.status==='paused')).toBe(true);expect(hits-before).toBe(1);expect(h.events.join(' ')).toContain('fehlt');
 },30000);
 it('lässt nach Abbruch keine späteren Aktionen zu',async()=>{
  const h=harness({},'Freigabe erforderlich');await expect(runBrowserJob(job(),h.store,[origin],true)).rejects.toThrow();expect(h.events.join(' ')).not.toContain('Test abgeschlossen');
 },30000);
 it('stoppt an Sicherheitsprüfungen ohne Umgehung',async()=>{
  const h=harness({},'Schritt 1 pausiert');await expect(runBrowserJob(job(definition('/security')),h.store,[origin],true)).rejects.toThrow();expect(h.events.join(' ')).toContain('Geschützte Sicherheits');
 },30000);
 it('lehnt nicht unabhängig freigegebene Zielseiten vor Browserstart ab',async()=>{const h=harness({});await expect(runBrowserJob(job(),h.store,[],true)).rejects.toThrow('Worker-Freigabe');});
});
