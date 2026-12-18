import { z } from 'zod';

export const runStatuses = ['draft','queued','running','paused','approval_required','succeeded','failed','cancelled'] as const;
export type RunStatus = typeof runStatuses[number];
export const statusLabel: Record<RunStatus,string> = { draft:'Entwurf', queued:'Wartend', running:'Wird ausgeführt', paused:'Pausiert', approval_required:'Freigabe erforderlich', succeeded:'Erfolgreich abgeschlossen', failed:'Fehlgeschlagen', cancelled:'Abgebrochen' };
export const fieldSchema = z.object({ key:z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), label:z.string().trim().min(1).max(100), type:z.enum(['text','email','date','number','select','secret']), required:z.boolean(), options:z.array(z.string().max(100)).max(30).default([]) }).strict();
export const stepSchema = z.object({ action:z.enum(['goto','fill','click','select','check','expect','screenshot','approval','mail']), label:z.string().trim().min(1).max(120), selector:z.string().max(300).default(''), value:z.string().max(1000).default(''), expectedUrl:z.string().max(500).default('') }).strict();
export const definitionSchema = z.object({ fields:z.array(fieldSchema).max(40), steps:z.array(stepSchema).min(1).max(100), expectedResult:z.string().trim().min(1).max(500) }).strict();
export type Definition = z.infer<typeof definitionSchema>;
export type TestStep = Definition['steps'][number];
export type TestField = Definition['fields'][number];

/** Exact origins, never globs or suffix matching. Local HTTP is ONLY for the isolated fixture harness. */
export function normalizeOrigin(raw:string, local=false):string {
  const u = new URL(raw);
  if (u.username || u.password || u.search || u.hash || u.pathname !== '/') throw new Error('Ziel muss eine reine Adresse ohne Pfad, Zugangsdaten oder Parameter sein.');
  if (u.protocol !== 'https:' && !(local && u.protocol === 'http:' && ['127.0.0.1','localhost'].includes(u.hostname))) throw new Error('Nur HTTPS-Testziele sind erlaubt.');
  if (u.hostname.includes('*') || /(^|\.)(localhost|local|internal|onion)$/.test(u.hostname) || u.hostname.includes(':') || /^\d/.test(u.hostname)) {
    if (!(local && ['127.0.0.1','localhost'].includes(u.hostname))) throw new Error('IP-Adressen und interne Ziele sind nicht erlaubt.');
  }
  return u.origin;
}
export function assertTarget(raw:string, origins:string[], local=false) {
  const u = new URL(raw);
  if (u.username || u.password || !origins.includes(normalizeOrigin(u.origin,local))) throw new Error('Testziel nicht freigegeben.');
  return u;
}
export function validateDefinition(raw:unknown, origins:string[], local=false):Definition {
  const d=definitionSchema.parse(raw);
  const keys=d.fields.map(f=>f.key);
  if(new Set(keys).size!==keys.length) throw new Error('Feldschlüssel müssen eindeutig sein.');
  if (!['expect','mail'].includes(d.steps.at(-1)?.action??'') || !d.steps.at(-1)?.value.trim()) throw new Error('Der letzte Schritt muss ein konkretes Ergebnis oder eine Testmail prüfen.');
  if (d.steps[0]?.action!=='goto') throw new Error('Der erste Schritt muss die Testseite öffnen.');
  for(const s of d.steps) {
    if(s.action==='goto') assertTarget(s.value,origins,local);
    if(s.expectedUrl) assertTarget(s.expectedUrl,origins,local);
    if(['fill','click','select','check'].includes(s.action)&&!s.expectedUrl) throw new Error('Interaktionen benötigen eine erwartete Seitenadresse.');
    if(['fill','click','select','check','expect'].includes(s.action)&&!s.selector) throw new Error('Selektor fehlt.');
    // Selectors never interpolate data. No executable code and no guessed action alternatives.
    if(s.selector.includes('{{') || /\|\||>>|xpath=|^\/\//i.test(s.selector)) throw new Error('Nur ein eindeutiger CSS-, label= oder testid=-Selektor ist erlaubt.');
    for(const match of s.value.matchAll(/\{\{\s*([a-z0-9_]+)\s*\}\}/g)) if(!keys.includes(match[1]!)) throw new Error('Unbekannter Feldplatzhalter.');
    if(s.action==='goto'&&s.value.includes('{{')) throw new Error('Zieladressen dürfen keine Platzhalter enthalten.');
  }
  return d;
}
export function validateInputs(d:Definition, input:Record<string,string>) {
  const output:Record<string,string>={};
  if(Object.keys(input).some(k=>!d.fields.some(f=>f.key===k))) throw new Error('Unbekannte Eingabefelder.');
  for(const f of d.fields){
    const v=input[f.key]??'';
    if(v.length>1000 || (f.required&&!v.trim())) throw new Error(`Bitte „${f.label}“ ausfüllen (maximal 1000 Zeichen).`);
    if(v && f.type==='email' && !z.string().email().safeParse(v).success) throw new Error(`„${f.label}“ ist keine E-Mail-Adresse.`);
    if(v && f.type==='date' && (!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v)) || new Date(v).toISOString().slice(0,10)!==v)) throw new Error('Ungültiges Testdatum.');
    if(v && f.type==='number' && !/^-?\d+(\.\d+)?$/.test(v)) throw new Error('Ungültige Testzahl.');
    if(v && f.type==='select'&&!f.options.includes(v)) throw new Error('Ungültige Auswahl.');
    output[f.key]=v;
  }
  return output;
}
export function renderValue(template:string,input:Record<string,string>) {
  return template.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/g,(_,k:string)=>{if(!(k in input)) throw new Error('Eingabewert fehlt.');return input[k]!;});
}
export function redact(message:string, values:string[]=[]) {
  let result=message.replace(/https?:\/\/[^\s"<>]+/g, raw=>{try {const u=new URL(raw);return `${u.origin}${u.pathname}${u.search?'?[MASKIERT]':''}`;}catch{return '[ADRESSE]';}});
  for(const value of [...values].filter(Boolean).sort((a,b)=>b.length-a.length)) result=result.split(value).join('[MASKIERT]');
  return result.replace(/(?:Bearer\s+|eyJ)[a-zA-Z0-9._-]+/g,'[TOKEN]').slice(0,800);
}
export function canControl(status:RunStatus, action:string) {
  return ({ queue:['draft'], cancel:['draft','queued','running','paused','approval_required'], pause:['running'], takeover:['running','paused','approval_required'], resume:['paused'], approve:['approval_required'], click:['paused'], fill:['paused'], check:['paused'], select:['paused'], screenshot:['running','paused','approval_required'] } as Record<string,string[]>)[action]?.includes(status)??false;
}
export const commandSchema=z.object({ runId:z.string().uuid(), action:z.enum(['queue','cancel','pause','takeover','resume','approve','click','fill','check','select','screenshot']), selector:z.string().max(300).default(''), value:z.string().max(1000).default('') }).strict();
export interface Bank {id:string;name:string;active:boolean}
export interface Environment {id:string;bank_id:string;name:string;origins:string[];authorization_ref:string;active:boolean}
export interface Version {id:string;flow_id:string;environment_id:string;name:string;version:number;status:'draft'|'tested'|'approved'|'disabled';definition:Definition}
export interface AutomationRun {id:string;version_id:string;reference:string;mailbox:string;status:RunStatus;validation:boolean;current_step:number;total_steps:number;worker_id:string|null;heartbeat_at:string|null;last_error:string|null;created_at:string;manual:boolean;expires_at:string}
export interface AutomationEvent {id:number;run_id:string;kind:string;message:string;created_at:string}
export interface WorkerInfo {id:string;heartbeat_at:string;active_run:string|null}
export interface Overview {banks:Bank[];environments:Environment[];versions:Version[];runs:AutomationRun[];workers:WorkerInfo[]}
