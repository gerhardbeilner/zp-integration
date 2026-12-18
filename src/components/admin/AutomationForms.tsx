import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card,CardContent,CardHeader,CardTitle } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { type Bank,type Environment,type Version,type Definition,type TestField,type TestStep } from '@/lib/automation';
export const selectClass='w-full h-10 rounded-md border border-input bg-background px-3 text-sm';
export function Field({label,children}:{label:string;children:React.ReactNode}){return <label className="grid gap-1.5 text-sm font-medium">{label}{children}</label>;}
export function BankForm({bank,onSave,pending}:{bank?:Bank;onSave:(d:{id?:string;name:string;active:boolean})=>void;pending:boolean}){
 const [name,setName]=useState(bank?.name??'');return <form onSubmit={e=>{e.preventDefault();onSave({...bank,name,active:bank?.active??true});}} className="flex gap-2 items-end"><div className="flex-1"><Field label="Name der Bank"><Input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></Field></div><Button disabled={pending}>Bank speichern</Button></form>;
}
export function EnvironmentForm({banks,onSave,pending}:{banks:Bank[];onSave:(d:any)=>void;pending:boolean}){
 const [bank,setBank]=useState(banks[0]?.id??''),[name,setName]=useState(''),[origin,setOrigin]=useState(''),[authorization_ref,setAuthorization]=useState('');
 return <form className="grid gap-4" onSubmit={e=>{e.preventDefault();onSave({bank_id:bank,name,origins:origin.split('\n').map(s=>s.trim()).filter(Boolean),authorization_ref,active:true});}}>
 <Field label="Bank der Testumgebung"><select required className={selectClass} value={bank} onChange={e=>setBank(e.target.value)}><option value="">Bank auswählen</option>{banks.filter(b=>b.active).map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></Field>
 <Field label="Name der Testumgebung"><Input required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></Field>
 <Field label="Freigegebene Zieladressen (eine je Zeile)"><Textarea required value={origin} onChange={e=>setOrigin(e.target.value)} placeholder="https://sandbox.beispiel.test"/></Field>
 <p className="text-xs text-muted-foreground">Nur genaue HTTPS-Adressen ohne Pfad. Auch benötigte Unterseiten-Dienste müssen einzeln freigegeben sein. Der Worker benötigt zusätzlich eine unabhängige Freigabe.</p>
 <Field label="Nachweis der Testfreigabe"><Textarea required minLength={10} maxLength={500} value={authorization_ref} onChange={e=>setAuthorization(e.target.value)} placeholder="Vertrag, Testvereinbarung oder interne Freigabereferenz – keine Zugangsdaten"/></Field>
 <Button disabled={pending||!bank}>Testumgebung speichern</Button></form>;
}
const newField=():TestField=>({key:'',label:'',type:'text',required:true,options:[]});
const newStep=():TestStep=>({action:'expect',label:'',selector:'',value:'',expectedUrl:''});
export function WorkflowEditor({environments,initial,onSave,pending}:{environments:Environment[];initial?:Version;onSave:(d:any)=>void;pending:boolean}){
 const [env,setEnv]=useState(initial?.environment_id??environments[0]?.id??''),[name,setName]=useState(initial?.name??''),[fields,setFields]=useState<TestField[]>(initial?.definition.fields??[]),[steps,setSteps]=useState<TestStep[]>(initial?.definition.steps??[{action:'goto',label:'Testseite öffnen',selector:'',value:'',expectedUrl:''},newStep()]),[result,setResult]=useState(initial?.definition.expectedResult??'');
 const updateField=(i:number,patch:Partial<TestField>)=>setFields(old=>old.map((f,n)=>n===i?{...f,...patch}:f));
 const updateStep=(i:number,patch:Partial<TestStep>)=>setSteps(old=>old.map((s,n)=>n===i?{...s,...patch}:s));
 return <form className="space-y-5" onSubmit={e=>{e.preventDefault();onSave({...(initial?{flow_id:initial.flow_id}:{}),environment_id:env,name,definition:{fields,steps,expectedResult:result}});}}>
 <div className="grid sm:grid-cols-2 gap-3"><Field label="Prozessbezeichnung"><Input required value={name} onChange={e=>setName(e.target.value)} maxLength={100}/></Field><Field label="Testumgebung des Ablaufs"><select required disabled={!!initial} className={selectClass} value={env} onChange={e=>setEnv(e.target.value)}><option value="">Testumgebung auswählen</option>{environments.map(e=><option key={e.id} value={e.id}>{e.name}</option>)}</select></Field></div>
 <div className="flex items-center justify-between"><h3 className="font-semibold">Benötigte Testfelder</h3><Button type="button" variant="outline" onClick={()=>setFields([...fields,newField()])}>Testfeld hinzufügen</Button></div>
 {fields.map((f,i)=><div className="border rounded-md p-3 grid sm:grid-cols-2 gap-3" key={i}>
 <Field label={`Feld ${i+1}: Bezeichnung`}><Input required value={f.label} onChange={e=>updateField(i,{label:e.target.value})}/></Field><Field label={`Feld ${i+1}: Schlüssel`}><Input required pattern="[a-z][a-z0-9_]{0,39}" value={f.key} onChange={e=>updateField(i,{key:e.target.value})} placeholder="vorname"/></Field>
 <Field label={`Feld ${i+1}: Typ`}><select className={selectClass} value={f.type} onChange={e=>updateField(i,{type:e.target.value as TestField['type']})}>{[['text','Text'],['email','Testpostfach'],['date','Datum'],['number','Zahl'],['select','Auswahl'],['secret','Geheimwert']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
 {f.type==='select'&&<Field label={`Feld ${i+1}: Auswahlwerte`}><Input value={f.options.join(',')} onChange={e=>updateField(i,{options:e.target.value.split(',')})}/></Field>}
 <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.required} onChange={e=>updateField(i,{required:e.target.checked})}/>Pflichtfeld</label><Button type="button" variant="ghost" onClick={()=>setFields(fields.filter((_,n)=>n!==i))}>Feld {i+1} entfernen</Button></div>)}
 <div className="flex items-center justify-between"><h3 className="font-semibold">Testschritte</h3><Button type="button" variant="outline" onClick={()=>setSteps([...steps,newStep()])}>Schritt hinzufügen</Button></div>
 <p className="text-xs text-muted-foreground">Werte können Feldschlüssel wie {'{{vorname}}'} verwenden. Kein Programmcode. Jeder Klick benötigt im Lauf eine menschliche Freigabe. Letzter Schritt: konkretes Ergebnis oder Testmail prüfen.</p>
 {steps.map((s,i)=><Card key={i}><CardHeader className="pb-2"><CardTitle className="text-sm">Schritt {i+1}</CardTitle></CardHeader><CardContent className="grid sm:grid-cols-2 gap-3">
 <Field label={`Schritt ${i+1}: Aktion`}><select className={selectClass} value={s.action} onChange={e=>updateStep(i,{action:e.target.value as TestStep['action']})}>{[['goto','Testseite öffnen'],['fill','Testfeld ausfüllen'],['click','Klicken (mit Freigabe)'],['select','Auswahl setzen'],['check','Kontrollfeld aktivieren'],['expect','Ergebnis prüfen'],['screenshot','Screenshot'],['approval','Menschliche Freigabe'],['mail','Testmail-Betreff prüfen']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></Field>
 <Field label={`Schritt ${i+1}: Bezeichnung`}><Input required value={s.label} onChange={e=>updateStep(i,{label:e.target.value})}/></Field>
 {['fill','click','select','check','expect'].includes(s.action)&&<Field label={`Schritt ${i+1}: Seitenelement`}><Input required value={s.selector} onChange={e=>updateStep(i,{selector:e.target.value})} placeholder="label=Vorname oder #vorname"/></Field>}
 {['goto','fill','select','expect','mail'].includes(s.action)&&<Field label={`Schritt ${i+1}: ${s.action==='goto'?'Zieladresse':'Wert / erwartetes Ergebnis'}`}><Input required value={s.value} onChange={e=>updateStep(i,{value:e.target.value})}/></Field>}
 {['fill','click','select','check'].includes(s.action)&&<Field label={`Schritt ${i+1}: Erwartete Seitenadresse`}><Input required type="url" value={s.expectedUrl} onChange={e=>updateStep(i,{expectedUrl:e.target.value})}/></Field>}
 <div className="sm:col-span-2 flex gap-2"><Button type="button" variant="ghost" disabled={i===0} onClick={()=>setSteps(old=>{const a=[...old];[a[i-1],a[i]]=[a[i]!,a[i-1]!];return a;})}>Schritt {i+1} nach oben</Button><Button type="button" variant="ghost" onClick={()=>setSteps(steps.filter((_,n)=>n!==i))}>Schritt {i+1} entfernen</Button></div>
 </CardContent></Card>)}
 <Field label="Erwartetes Gesamtergebnis"><Textarea required maxLength={500} value={result} onChange={e=>setResult(e.target.value)}/></Field>
 <Button disabled={pending||!env}>Als neue Entwurfsversion speichern</Button><p className="text-xs text-muted-foreground">Gespeicherte Versionen werden nie überschrieben. Erst validieren, dann gesondert freigeben.</p></form>;
}
export function TestRunForm({versions,onSave,pending}:{versions:Version[];onSave:(d:any)=>void;pending:boolean}){
 const [version,setVersion]=useState(''),[reference,setReference]=useState(''),[values,setValues]=useState<Record<string,string>>({}),[confirmed,setConfirmed]=useState(false),[validation,setValidation]=useState(false);
 const v=versions.find(v=>v.id===version);
 return <form className="space-y-4" onSubmit={e=>{e.preventDefault();onSave({version_id:version,reference,input:values,validation,syntheticConfirmed:confirmed});}}>
 <Field label="Kontoeröffnungs-Testablauf"><select required className={selectClass} value={version} onChange={e=>{setVersion(e.target.value);setValues({});setConfirmed(false);const next=versions.find(v=>v.id===e.target.value);setValidation(next?.status!=='approved');}}><option value="">Ablauf auswählen</option>{versions.filter(v=>v.status!=='disabled').map(v=><option key={v.id} value={v.id}>{v.name} · v{v.version} · {v.status==='approved'?'freigegeben':'nur Validierung'}</option>)}</select></Field>
 <Field label="Testreferenz"><Input required maxLength={100} value={reference} onChange={e=>setReference(e.target.value)}/></Field>
 {v&&<><p className="text-xs text-muted-foreground">Ein eindeutiges Testpostfach wird beim Speichern zugeordnet. Testpostfach-Felder werden automatisch damit befüllt.</p><div className="grid sm:grid-cols-2 gap-3">{v.definition.fields.map(f=><Field key={f.key} label={f.label}>{f.type==='email'?<Input disabled value="Wird automatisch zugeordnet"/>:f.type==='select'?<select required={f.required} className={selectClass} value={values[f.key]??''} onChange={e=>setValues({...values,[f.key]:e.target.value})}><option value="">Bitte auswählen</option>{f.options.map(o=><option key={o}>{o}</option>)}</select>:<Input required={f.required} maxLength={1000} type={f.type==='secret'?'password':f.type} value={values[f.key]??''} onChange={e=>setValues({...values,[f.key]:e.target.value})}/>}</Field>)}</div>
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={validation} disabled={v.status!=='approved'} onChange={e=>setValidation(e.target.checked)}/>Validierungslauf für genau diese Ablaufversion</label></>}
 <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Ich verwende ausschließlich synthetische Testdaten in einer ausdrücklich autorisierten Testumgebung.</label>
 <Button disabled={pending||!v||!confirmed}>Testauftrag als Entwurf speichern</Button><p className="text-xs text-muted-foreground">Speichern startet noch keinen Browser. Die Ausführung wird separat freigegeben.</p></form>;
}
