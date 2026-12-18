import { Button } from '@/components/ui/button';
import { Inbox, Send, Trash2, Folder, Plus, Pencil, X, Mail } from 'lucide-react';
import type { MailboxFilter } from '@/lib/mailbox';
import type { MailFolder } from '@/components/mail/PostfachFoldersBar';
export function MailboxFolders({filter,folder,folders,counts,unread,onSelect,onCreate,onRename,onDelete}: {
  filter:MailboxFilter; folder:string|null; folders:MailFolder[]; counts:Record<string,number>; unread:number;
  onSelect:(filter:MailboxFilter,folder:string|null)=>void; onCreate:()=>void; onRename:(folder:MailFolder)=>void; onDelete:(folder:MailFolder)=>void;
}) {
  const builtins=[{id:'received',name:'Posteingang',icon:Inbox},{id:'sent',name:'Gesendet',icon:Send},{id:'all',name:'Alle Nachrichten',icon:Mail},{id:'trash',name:'Papierkorb',icon:Trash2}] as const;
  return <aside aria-label="Postfach-Ordner" className="min-w-0 md:col-span-2 xl:col-span-1 border-b xl:border-b-0 xl:border-r border-border p-3 space-y-4 bg-muted/30">
    <nav className="flex flex-wrap xl:flex-col gap-1">{builtins.map(f=><button key={f.id} type="button" aria-current={!folder&&filter===f.id?'page':undefined} onClick={()=>onSelect(f.id,null)} className={`flex items-center gap-2 rounded-lg text-sm px-3 py-2.5 text-left ${!folder&&filter===f.id?'bg-primary/10 text-primary font-semibold':'hover:bg-accent text-muted-foreground'}`}><f.icon className="h-4 w-4 shrink-0"/><span>{f.name}</span>{f.id==='received'&&unread>0&&<span className="ml-auto text-xs tabular-nums">{unread}</span>}</button>)}</nav>
    <div><div className="flex items-center justify-between px-2 mb-1"><span className="text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">Eigene Ordner</span><Button size="icon" variant="ghost" aria-label="Ordner erstellen" className="h-7 w-7" onClick={onCreate}><Plus className="h-4 w-4"/></Button></div>
      {folders.map(f=><div key={f.id} className={`flex items-center rounded-lg ${folder===f.id?'bg-accent':''}`}><button type="button" onClick={()=>onSelect('all',f.id)} aria-current={folder===f.id?'page':undefined} className="flex flex-1 min-w-0 items-center gap-2 p-2 text-sm text-left"><Folder className="h-4 w-4 shrink-0"/><span className="truncate">{f.name}</span><span className="ml-auto text-xs text-muted-foreground">{counts[f.id]??0}</span></button><Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`${f.name} umbenennen`} onClick={()=>onRename(f)}><Pencil className="h-3 w-3"/></Button><Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label={`${f.name} entfernen`} onClick={()=>onDelete(f)}><X className="h-3 w-3"/></Button></div>)}
      {folders.length===0&&<p className="text-xs text-muted-foreground px-2 py-2">Ordner für deine Organisation anlegen.</p>}
    </div>
  </aside>;
}
