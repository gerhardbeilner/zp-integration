import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Inbox, Loader2, Reply, Send } from 'lucide-react';
import type { MailboxThread } from '@/lib/mailbox';
export function MailboxThreadList({threads,selected,checked,onToggle,onOpen,loading,error,total,offset,onPage}: {
  threads:MailboxThread[]; selected:string|null; checked:Set<string>; onToggle:(peer:string)=>void; onOpen:(t:MailboxThread)=>void;
  loading:boolean; error:string|null; total:number; offset:number; onPage:(offset:number)=>void;
}) {
  return <section aria-label="Nachrichtenliste" className="min-w-0 flex flex-col flex-1">
    <div className="overflow-auto max-h-[calc(100dvh-16rem)] divide-y divide-border flex-1">
      {error&&<p role="alert" className="p-5 text-sm text-destructive">{error}</p>}
      {loading&&<p role="status" className="p-5 text-sm flex gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin"/>Nachrichten laden…</p>}
      {!loading&&!error&&threads.length===0&&<div className="p-10 text-center text-muted-foreground"><Inbox className="mx-auto mb-3 h-8 w-8 opacity-40"/><p className="text-sm">Keine Nachrichten in diesem Ordner.</p></div>}
      {threads.map(t=><div key={t.peer} className={`flex items-start gap-2 px-3 py-4 ${selected===t.peer?'bg-primary/5':'hover:bg-muted/50'} ${checked.has(t.peer)?'bg-accent':''}`}>
        <Checkbox className="mt-1 shrink-0" checked={checked.has(t.peer)} onCheckedChange={()=>onToggle(t.peer)} aria-label={`${t.name} auswählen`}/>
        <button type="button" className="flex-1 min-w-0 text-left space-y-1" onClick={()=>onOpen(t)} aria-label={`Nachrichten von ${t.name} öffnen`}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><span className={`truncate text-sm ${t.unread?'font-bold':'font-medium'}`}>{t.name}</span><time className="text-[11px] text-muted-foreground">{new Date(t.last_at).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit'})}</time></div>
          <p className={`text-xs truncate ${t.unread?'font-semibold':''}`}>{t.subject||'(Ohne Betreff)'}</p>
          <p className="text-xs text-muted-foreground truncate">{t.last_direction==='out'?<Send className="inline h-3 w-3 mr-1"/>:<Reply className="inline h-3 w-3 mr-1"/>}{t.preview}</p>
          {t.unread>0&&<span className="inline-flex text-[10px] rounded-full bg-primary/10 text-primary px-2 py-0.5">{t.unread} ungelesen</span>}
        </button>
      </div>)}
    </div>
    <div className="flex items-center justify-between p-3 border-t border-border text-xs text-muted-foreground"><span>{total?`${offset+1}–${Math.min(offset+50,total)} von ${total}`:'0 Nachrichten'}</span><div className="flex gap-1"><Button size="sm" variant="ghost" disabled={offset===0||loading} onClick={()=>onPage(Math.max(0,offset-50))}>Zurück</Button><Button size="sm" variant="ghost" disabled={offset+50>=total||loading} onClick={()=>onPage(offset+50)}>Weiter</Button></div></div>
  </section>;
}
