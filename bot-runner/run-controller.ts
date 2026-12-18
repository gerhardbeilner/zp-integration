import type { BrowserContext, Page } from 'playwright';
import { assertTarget, renderValue, validateDefinition, validateInputs, redact, type Definition, type RunStatus, type TestStep } from '../src/lib/automation.ts';
export interface Command {id:string;action:string;selector:string;value:string}
export interface Job {id:string;lease_id:string;input_data:Record<string,string>;mailbox:string;created_at:string;definition:Definition;origins:string[]}
export interface Store {tick:()=>Promise<{status:RunStatus;command?:Command|null}>;report:(patch:Record<string,unknown>,event?:string,command?:string)=>Promise<void>;screenshot:(buffer:Buffer)=>Promise<string>;mail:(mailbox:string,since:string,expected:string)=>Promise<boolean>}
export class Stopped extends Error {}
export function locator(page:Page,selector:string){if(selector.startsWith('label='))return page.getByLabel(selector.slice(6),{exact:true});if(selector.startsWith('testid='))return page.getByTestId(selector.slice(7));return page.locator(selector);}
async function securityBoundary(page:Page){
 const text=await page.locator('body').innerText({timeout:3000});
 if(/captcha|recaptcha|hcaptcha|sicherheitsüberprüfung|videoident|postident|phototan|identitätsprüfung|ausweis hochladen/i.test(text)) throw new Error('Geschützte Sicherheits- oder Identitätsprüfung erkannt. Kein Fortsetzen oder manuelles Umgehen in dieser Plattform.');
}
export async function executeJob(context:BrowserContext,page:Page,job:Job,store:Store,local=false){
 const def=validateDefinition(job.definition,job.origins,local);const input=validateInputs(def,job.input_data);
 const secrets=Object.values(input);let status:RunStatus='running',index=0,manual=false,approved=-1,closed=false;
 let lastShot=0;let pumping:Promise<void>|null=null;let fatal:unknown=null;
 const report=async(patch:Record<string,unknown>,event?:string,command?:string)=>{await store.report(patch,event?redact(event,secrets):undefined,command);};
 const shot=async()=>{
  if(page.isClosed())return;
  const buffer=await page.screenshot({fullPage:false,mask:[page.locator('input,textarea,[data-sensitive]')],timeout:5000});
  const path=await store.screenshot(buffer);await report({screenshot_path:path});
 };
 const verify=async(step:TestStep|undefined)=>{
  if(page.url()!=='about:blank'){assertTarget(page.url(),job.origins,local);await securityBoundary(page);}
  if(!step)return;
  if(step.expectedUrl&&page.url()!==step.expectedUrl)throw new Error('Unerwartete Seite: Zustandsprüfung fehlgeschlagen.');
  if(['click','fill','select','check','expect'].includes(step.action)){
   const el=locator(page,step.selector);if(await el.count()!==1)throw new Error('Erwartetes Seitenelement fehlt oder ist nicht eindeutig.');
   if(!await el.isVisible())throw new Error('Erwartetes Seitenelement ist nicht sichtbar.');
  }
 };
 const perform=async(action:string,selector:string,value:string)=>{
  await verify({action:action as TestStep['action'],selector,value,label:'Manuelle Korrektur',expectedUrl:def.steps[index]?.expectedUrl??''});
  const el=locator(page,selector);
  if(action==='fill')await el.fill(value,{timeout:10000});else if(action==='select')await el.selectOption(value,{timeout:10000});else if(action==='check')await el.check({timeout:10000});else await el.click({timeout:10000});
 };
 const pump=async()=>{
  const tick=await store.tick();
  if(['cancelled','failed','succeeded'].includes(tick.status))throw new Stopped('Lauf beendet.');
  const c=tick.command;
  if(!c)return;
  if(['pause','takeover'].includes(c.action)){status='paused';manual=c.action==='takeover';await report({status,manual},manual?'Manuelle Übernahme derselben Sitzung bestätigt.':'Bot pausiert.',c.id);}
  else if(c.action==='screenshot'){await shot();await report({},'Screenshot erstellt.',c.id);}
  else if(c.action==='resume'||c.action==='approve'){
   try{await verify(def.steps[index]);if(c.action==='approve'){if(status!=='approval_required')throw new Error('Keine Freigabe offen.');approved=index;}
    status='running';manual=false;await report({status,manual,last_error:null},'Zustand geprüft; kontrolliert fortgesetzt.',c.id);
   }catch{await report({last_error:'Zustandsprüfung fehlgeschlagen. Ablauf korrigieren oder Auftrag abbrechen.'},'Fortsetzen abgelehnt.',c.id);}
  } else {
   if(status!=='paused'||!manual)throw new Error('Manuelle Übernahme nicht bestätigt.');
   const reviewed=def.steps.find(s=>s.action===c.action&&s.selector===c.selector);
   if(!reviewed)throw new Error('Manuelle Aktion nicht freigegeben.');
   // Only the existing synthetic value, never arbitrary passwords/TANs or external addresses.
   const value=renderValue(reviewed.value,input);
   if(c.action!=='click'&&c.value!==value)throw new Error('Nur hinterlegte synthetische Testdaten sind zulässig.');
   try {await perform(c.action,c.selector,value);await report({},'Freigegebene manuelle Aktion ausgeführt.',c.id);await shot();}
   catch {await report({last_error:'Manuelle Aktion nicht möglich.'},'Manuelle Aktion fehlgeschlagen.',c.id);}
  }
 };
 // A concurrent heartbeat only closes the context on cancel/lease loss. It never performs browser actions.
 const timer=setInterval(()=>{
  if(closed||pumping)return;
  pumping=originalTick().then(t=>{if(t.command){pending.push(t.command);}if(['cancelled','failed','succeeded'].includes(t.status))throw new Stopped();}).catch(async e=>{fatal=e;await context.close().catch(()=>{});}).finally(()=>{pumping=null;});
 },1000);
 const pending:Command[]=[];
 const originalTick=store.tick.bind(store);
 store.tick=async()=>{const c=pending.shift();if(c)return {status,command:c};return originalTick();};
 // In-flight control is acknowledged exclusively at a boundary. One serial executor owns all browser actions.
 try{
  for(;;){
   if(fatal)throw fatal;
   await pump();
   if(status!=='running'){if(Date.now()-lastShot>3000){await shot().catch(()=>{});lastShot=Date.now();}await new Promise(r=>setTimeout(r,150));continue;}
   if(index>=def.steps.length){await report({status:'succeeded',manual:false},'Erwartetes Ergebnis geprüft; Test abgeschlossen.');break;}
   const s=def.steps[index]!;
   try{
    await verify(s.action==='goto'?undefined:s);
    // Every click requires an explicit approval in this run, including manual mode. No guessed next button.
    if((s.action==='approval'||s.action==='click')&&approved!==index){status='approval_required';manual=false;await report({status,manual},`Freigabe erforderlich: ${s.label}`);await shot();continue;}
    const value=renderValue(s.value,input);
    switch(s.action){
     case 'goto':{assertTarget(value,job.origins,local);const r=await page.goto(value,{waitUntil:'domcontentloaded',timeout:15000});if(!r||r.status()>=400)throw new Error('Testseite nicht erreichbar.');await securityBoundary(page);break;}
     case 'fill':case 'select':case 'check':case 'click':await perform(s.action,s.selector,value);break;
     case 'expect':{const el=locator(page,s.selector);await el.waitFor({state:'visible',timeout:10000});if(value&&!(await el.innerText()).includes(value))throw new Error('Erwartetes Ergebnis fehlt.');break;}
     case 'screenshot':await shot();break;
     case 'mail':if(!await store.mail(job.mailbox,job.created_at,value))throw new Error('Erwartete Testmail fehlt.');break;
     case 'approval':break;
    }
    index++;approved=-1;await report({current_step:index},`Schritt ${index}/${def.steps.length}: ${s.label}`);await shot();
   }catch(e){if(fatal)throw fatal;status='paused';manual=false;await report({status,manual,last_error:'Testschritt nicht ausführbar. Erwartete Seite, Felder, Testdaten und Testmail prüfen.'},`Schritt ${index+1} pausiert: ${redact(e instanceof Error?e.message:'Browserfehler',secrets)}`);await shot().catch(()=>{});}
  }
 }finally{closed=true;clearInterval(timer);await (pumping as Promise<void>|null)?.catch(()=>{});store.tick=originalTick;}
}
