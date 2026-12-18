import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useMutation,useQuery,useQueryClient } from '@tanstack/react-query';
import { automationControl,automationDetail } from '@/lib/automation.functions';
import { canControl,statusLabel,type Version } from '@/lib/automation';
import { Button } from '@/components/ui/button';
import { Card,CardContent,CardHeader,CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Field,selectClass } from './AutomationForms';
import { Input } from '@/components/ui/input';
export function AutomationRunDetail({id,version}:{id:string;version?:Version}){
 const fn=useServerFn(automationDetail),control=useServerFn(automationControl),qc=useQueryClient();
 const [live,setLive]=useState(true),[manualStep,setManualStep]=useState(''),[value,setValue]=useState('');
 const query=useQuery({queryKey:['automation-detail',id],queryFn:()=>fn({data:{id}}),refetchInterval:live?2500:false,retry:false});
 const mutation=useMutation({mutationFn:control,onSuccess:()=>{void qc.invalidateQueries({queryKey:['automation-detail',id]});void qc.invalidateQueries({queryKey:['automation']});}});
 if(query.isPending)return <p role="status">Testauftrag laden…</p>;
 if(query.error||!query.data)return <div role="alert">Testauftrag konnte nicht geladen werden.<Button variant="outline" onClick={()=>query.refetch()}>Erneut laden</Button></div>;
 const {run,events,screenshot,commands}=query.data;
 const heartbeat=run.heartbeat_at?Date.now()-Date.parse(run.heartbeat_at):Infinity;
 const active=['running','paused','approval_required'].includes(run.status),alive=heartbeat<30000;
 const commandPending=commands.some(c=>['pending','claimed'].includes(c.status));
 const send=(action:any,selector='',v='')=>mutation.mutate({data:{runId:id,action,selector,value:v}});
 const step=version?.definition.steps[Number(manualStep)];
 return <div className="space-y-5"><div className="grid sm:grid-cols-2 gap-3 text-sm"><div><p className="text-muted-foreground">Testreferenz</p><p className="font-semibold">{run.reference}</p></div><div><Badge>{statusLabel[run.status]}</Badge>{run.validation&&<Badge variant="outline" className="ml-2">Validierung</Badge>}</div>
 <div><p className="text-muted-foreground">Ablaufversion</p>{version?`${version.name} · v${version.version}`:run.version_id}</div><div><p className="text-muted-foreground">Testpostfach</p><p className="break-all">{run.mailbox}</p></div><div><p className="text-muted-foreground">Worker</p><p className="break-all">{run.worker_id??'Noch nicht zugewiesen'}</p></div><div><p className="text-muted-foreground">Letztes Lebenszeichen</p>{run.heartbeat_at?new Date(run.heartbeat_at).toLocaleString('de-DE'):'Noch keines'}{active&&!alive&&<p className="text-destructive">Keine aktive Sitzung bestätigt</p>}</div></div>
 <div><div className="flex justify-between text-sm mb-2"><span>Fortschritt</span><span>{run.current_step} / {run.total_steps}</span></div><progress className="w-full h-2 accent-primary" value={run.current_step} max={Math.max(run.total_steps,1)}/><p className="text-sm text-muted-foreground mt-2">Aktueller Schritt: {version?.definition.steps[run.current_step]?.label??(run.status==='succeeded'?'Abgeschlossen':'–')}</p></div>
 {run.last_error&&<p role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm">{run.last_error}</p>}
 <div className="flex flex-wrap gap-2">{([['queue','Zur Ausführung freigeben'],['pause','Bot pausieren'],['takeover','Browser übernehmen'],['resume','Browser zurückgeben & fortsetzen'],['approve','Diesen Schritt freigeben'],['screenshot','Screenshot erstellen'],['cancel','Auftrag abbrechen']] as const).map(([action,label])=>canControl(run.status,action)&&<Button key={action} variant={action==='cancel'?'destructive':'outline'} disabled={mutation.isPending||commandPending||(active&&!alive)} onClick={()=>send(action)}>{label}</Button>)}</div>
 {commandPending&&<p role="status" className="text-sm text-muted-foreground">Steuerbefehl wartet auf Bestätigung des Workers. Noch keine manuelle Übernahme bestätigt.</p>}
 {mutation.error&&<p role="alert" className="text-sm text-destructive">{mutation.error.message}</p>}
 <Card><CardHeader className="flex-row items-center justify-between"><CardTitle className="text-base">Live-Browser</CardTitle><Button size="sm" variant="outline" onClick={()=>setLive(!live)}>{live?'Bildaktualisierung pausieren':'Bildaktualisierung fortsetzen'}</Button></CardHeader><CardContent className="space-y-3">
 <p className="text-xs text-muted-foreground">Dieselbe isolierte Browsersitzung. Kein neues Fenster und keine exportierten Cookies. Eingabefelder werden im Bild maskiert.</p>
 {screenshot?<img src={screenshot} alt="Aktuelles Browserbild des Testauftrags" width={1280} height={900} className="w-full aspect-[1280/900] object-contain border rounded-md bg-muted"/>:<div className="aspect-video border rounded-md bg-muted grid place-items-center text-sm text-muted-foreground p-4 text-center">Noch kein Browserbild vorhanden. Erst nach Start durch einen verbundenen Worker.</div>}
 {run.manual&&run.status==='paused'&&<div className="space-y-3 border rounded-md p-3"><p className="font-medium text-sm">Manuelle Übernahme aktiv – Bot führt keine Schritte aus</p><p className="text-xs text-muted-foreground">Nur ausdrücklich definierte Aktionen und hinterlegte synthetische Werte sind zulässig. Keine freie Navigation oder Umgehung von Sicherheitsprüfungen.</p><Field label="Freigegebene manuelle Aktion"><select value={manualStep} className={selectClass} onChange={e=>setManualStep(e.target.value)}><option value="">Aktion auswählen</option>{version?.definition.steps.map((s,i)=>['click','fill','select','check'].includes(s.action)&&<option key={i} value={i}>{i+1}. {s.label}</option>)}</select></Field>{step&&step.action!=='click'&&<Field label="Hinterlegter synthetischer Testwert"><Input type="password" autoComplete="off" value={value} onChange={e=>setValue(e.target.value)}/></Field>}<Button disabled={!step||mutation.isPending||commandPending||!alive} onClick={()=>step&&send(step.action,step.selector,value)}>Manuelle Aktion ausführen</Button></div>}
 </CardContent></Card>
 <Card><CardHeader><CardTitle className="text-base">Ereignisprotokoll & Fehlerdiagnose</CardTitle></CardHeader><CardContent><ol className="divide-y text-sm">{events.map(e=><li key={e.id} className="py-3 grid sm:grid-cols-[150px_minmax(0,1fr)] gap-2"><time className="text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString('de-DE')}</time><span className="break-words">{e.message}</span></li>)}</ol>{events.length===0&&<p className="text-sm text-muted-foreground">Noch keine Ereignisse.</p>}</CardContent></Card>
 </div>;
}
