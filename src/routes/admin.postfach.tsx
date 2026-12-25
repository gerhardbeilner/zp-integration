import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AutoGrowTextarea } from "@/components/ui/auto-grow-textarea";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { ArrowLeft, Loader2, PenSquare, Search, RefreshCw, Reply, Send, CheckCheck, FileText } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { AttachmentPicker, AttachmentList, type PendingAttachment } from "@/components/mail/MailAttachments";
import { syncInbox, setThreadHandled, sendPortalMail, getMailComposeContext } from "@/lib/lead-mailing.functions";
import { listMailFolders, createMailFolder, renameMailFolder, deleteMailFolder, assignThreadFolder } from "@/lib/postfach-tools.functions";
import { getMailAiSuggestion, logAiCorrection } from "@/lib/ai-chat-helper.functions";
import { type MailFolder } from "@/components/mail/PostfachFoldersBar";
import { PostfachContractDialog } from "@/components/mail/PostfachContractDialog";
import { AiReplyTools, type RefineMode } from "@/components/ai/AiReplyTools";
import { ComposeMailDialog } from "@/components/mail/ComposeMailDialog";
import { MailTemplatePicker } from "@/components/mail/MailTemplatePicker";
import { useAuth } from "@/contexts/AuthContext";
import { Trash2, Undo2, MailOpen, Mail, FolderInput } from "lucide-react";
import { MailboxFolders } from "@/components/mail/MailboxFolders";
import { MailboxThreadList } from "@/components/mail/MailboxThreadList";
import { listPortalMailbox, changeMailboxThreads, getPortalMailMessages } from "@/lib/mailbox.functions";
import type { MailboxFilter, MailboxAction } from "@/lib/mailbox";
import { MAIL_BLOCK_PREFIX, normalizeMailAddress } from "@/lib/lead-mailing";
import { mailSyncError } from "@/lib/mail-sync-error";
async function sendWithOverride(fn: (o: boolean) => Promise<unknown>) {
  try { return await fn(false); } catch (e: any) {
    const msg = String(e?.message ?? "");
    if (!msg.startsWith(MAIL_BLOCK_PREFIX)) throw e;
    const why = msg.slice(MAIL_BLOCK_PREFIX.length).trim();
    if (!window.confirm(`${why}\n\nSperre aufheben und trotzdem senden?`)) throw new Error("Nicht gesendet.");
    return await fn(true);
  }
}


export const Route = createFileRoute("/admin/postfach")({
  validateSearch: (s:Record<string,unknown>): {filter?:string;q?:string;folder?:string} => ({...(typeof s["filter"]==='string'?{filter:s["filter"]}:{}),...(typeof s["q"]==='string'?{q:s["q"]}:{}),...(typeof s["folder"]==='string'?{folder:s["folder"]}:{})}),
  head: () => ({ meta: [
    { title: "Postfach – Admin-Portal" },
    { name: "description", content: "Alle E-Mails mit Leads, Bewerbern und Mitarbeitern lesen, beantworten und neu schreiben." },
    { property: "og:title", content: "Postfach – Admin-Portal" },
    { property: "og:description", content: "Gemeinsames Postfach für Leads, Bewerber und Mitarbeiter." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: PostfachPage,
});

function ago(iso: string) {
  const d = (Date.now() - new Date(iso).getTime()) / 60000;
  if (d < 1) return "gerade eben";
  if (d < 60) return `vor ${Math.round(d)} Min.`;
  if (d < 1440) return `vor ${Math.round(d / 60)} Std.`;
  if (d < 10080) return `vor ${Math.round(d / 1440)} Tg.`;
  return new Date(iso).toLocaleDateString("de-DE");
}
const KIND_LABEL: Record<string, string> = { lead: "Lead", employee: "Mitarbeiter", other: "Extern" };

function PostfachPage() {
  const listFn = useServerFn(listPortalMailbox);
  const threadFn = useServerFn(getPortalMailMessages);
  const handledFn = useServerFn(setThreadHandled);
  const sendFn = useServerFn(sendPortalMail);
  const [files, setFiles] = useState<PendingAttachment[]>([]);
  const { isAdmin } = useAuth();
  const ctxFn = useServerFn(getMailComposeContext);
  const [senders, setSenders] = useState<{ tenant_id: string; name: string }[]>([]);
  const [pickTenant, setPickTenant] = useState("");
  useEffect(() => { ctxFn({ data: {} }).then((r: any) => setSenders(r.senders ?? [])).catch(() => {}); }, [ctxFn]);
  const routeSearch = Route.useSearch();
  const navigate = Route.useNavigate();
  const filter: MailboxFilter = ['all','sent','trash','received'].includes(routeSearch.filter ?? '') ? routeSearch.filter as MailboxFilter : 'received';
  const q = routeSearch.q ?? '';
  const activeFolderId = routeSearch.folder ?? null;
  const [offset,setOffset] = useState(0);
  const [total,setTotal] = useState(0);
  const [folderCounts,setFolderCounts] = useState<Record<string,number>>({});
  const [checked,setChecked] = useState<Set<string>>(new Set());
  const [listError,setListError] = useState<string|null>(null);
  const [listLoading,setListLoading] = useState(true);
  const [messageLoading,setMessageLoading] = useState(false);
  const [messageError,setMessageError] = useState<string|null>(null);
  const [hasOlder,setHasOlder] = useState(false);
  const [messageOffset,setMessageOffset] = useState(0);
  const openVersion = useRef(0);
  const actionFn = useServerFn(changeMailboxThreads);
  const queryClient = useQueryClient();
  const actionMutation = useMutation({ mutationFn: actionFn, onSuccess: () => queryClient.invalidateQueries({ queryKey:['portal-mailbox'] }) });
  const selectFolder = (next:MailboxFilter,folder:string|null) => { setSelected(null);setMessages([]);setChecked(new Set());setOffset(0);openVersion.current++;navigate({ to:'.',search:{ filter:next,...(folder?{folder}:{}),...(q?{q}:{}) } }); };

  const [threads, setThreads] = useState<any[] | null>(null);
  const [selected, setSelected] = useState<any | null>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [contractOpen, setContractOpen] = useState(false);
  const [autoMoveContractFolder, setAutoMoveContractFolder] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [folders, setFolders] = useState<MailFolder[]>([]);
  const [folderByPeer, setFolderByPeer] = useState<Record<string, string>>({});
  const listFoldersFn = useServerFn(listMailFolders);
  const createFolderFn = useServerFn(createMailFolder);
  const renameFolderFn = useServerFn(renameMailFolder);
  const deleteFolderFn = useServerFn(deleteMailFolder);
  const assignFolderFn = useServerFn(assignThreadFolder);
  const mailAiFn = useServerFn(getMailAiSuggestion);
  const logCorrectionFn = useServerFn(logAiCorrection);
  /** Letzter KI-Entwurf – beim Senden wird deine Änderung daran als Stil-Beispiel gemerkt. */
  const lastSuggestionRef = useRef<string | null>(null);

  const loadFolders = useCallback(async () => {
    try {
      const r = await listFoldersFn();
      setFolders(r.folders);
      setFolderByPeer(r.byPeer);
    } catch { /* Migration evtl. noch nicht eingespielt */ }
  }, [listFoldersFn]);
  useEffect(() => { void loadFolders(); }, [loadFolders]);
  const [unreadTotal, setUnreadTotal] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{ error: boolean; text: string } | null>(null);
  const syncInFlight = useRef(false);
  const loadVersion = useRef(0);
  const syncFn = useServerFn(syncInbox);

  const load = useCallback(async () => {
    const version = ++loadVersion.current;
    try {
      setListLoading(true);setListError(null);
      const r = await listFn({ data: { filter, q, offset, folder:activeFolderId } });
      if (version !== loadVersion.current) return;
      setThreads(r.threads);setTotal(r.total);setFolderCounts(r.folderCounts);
      setUnreadTotal(r.unreadTotal ?? 0);
    } catch (e: any) { if(version===loadVersion.current){setListError(e?.message ?? "Laden fehlgeschlagen");setThreads([]);} } finally { if(version===loadVersion.current)setListLoading(false); }
  }, [listFn, filter, q, offset, activeFolderId]);
  const latestLoad = useRef(load);
  latestLoad.current = load;
  const refreshSelected = useRef(async () => {});
  refreshSelected.current = async () => {
    if (!selected) return;
    const version=openVersion.current;
    const r = await threadFn({ data: { peer: selected.peer,trash:filter==='trash',offset:0 } });
    if(version!==openVersion.current)return;
    setMessages(r.messages);setHasOlder(r.hasMore);setMessageOffset(0);
  };
  useEffect(() => { const h = setTimeout(load, 200); return () => clearTimeout(h); }, [load]);

  const sync = useCallback(async (manual: boolean) => {
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    setSyncing(true);
    try {
      const r = await syncFn();
      const notice = r.error ? mailSyncError(r.error) : (r.stored > 0 ? `${r.stored} neue Mail${r.stored === 1 ? "" : "s"} abgerufen` : "Abruf abgeschlossen – keine neuen eingegangenen Mails.");
      setSyncNotice({ error: !!r.error, text: notice });
      if (r.error && manual) toast.error(notice);
      await latestLoad.current();
      await refreshSelected.current();
    } catch (e: any) {
      const notice = mailSyncError(e);
      setSyncNotice({ error: true, text: notice });
      if (manual) toast.error(notice);
    } finally { syncInFlight.current = false; setSyncing(false); }
  }, [syncFn]);
  useEffect(() => {
    if (!isAdmin) return; // Abruf beim Anbieter nur für Admins; Caller sehen die abgerufenen Mails.
    sync(false);
    const h = setInterval(() => sync(false), 3 * 60 * 1000);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const open = async (t: any) => {
    const version=++openVersion.current;
    setSelected(t);setMessages([]);setMessageLoading(true);setMessageError(null);
    setSubject(t.subject?.startsWith("Re:") ? t.subject : `Re: ${t.subject ?? "Ihre Nachricht"}`);
    setText("");setFiles([]);setPickTenant("");setAutoMoveContractFolder(false);setMessageOffset(0);
    try {
      if(filter!=='trash')await actionMutation.mutateAsync({ data:{peers:[t.peer],action:'read',trash:false} });
      const r=await threadFn({data:{peer:t.peer,trash:filter==='trash',offset:0}});
      if(version!==openVersion.current)return;
      setMessages(r.messages);setHasOlder(r.hasMore);void load();
    } catch(e:any) { if(version===openVersion.current)setMessageError(e?.message??'Nachrichten konnten nicht geöffnet werden.'); }
    finally { if(version===openVersion.current)setMessageLoading(false); }
  };
  const older = async () => {
    if(!selected)return;const version=openVersion.current;setMessageLoading(true);
    try { const r=await threadFn({data:{peer:selected.peer,trash:filter==='trash',offset:messageOffset+50}});if(version!==openVersion.current)return;setMessages(prev=>[...r.messages,...prev]);setMessageOffset(v=>v+50);setHasOlder(r.hasMore); }
    catch(e:any){toast.error(e?.message??'Ältere Nachrichten konnten nicht geladen werden.');}finally{if(version===openVersion.current)setMessageLoading(false);}
  };
  const applyAction = async (action:MailboxAction) => {
    const peers=checked.size?[...checked]:selected?[selected.peer]:[];if(!peers.length)return;
    if(action==='delete'&&!window.confirm(`${peers.length} Unterhaltung(en) im Papierkorb endgültig löschen? Diese Aktion ist nicht rückgängig zu machen.`))return;
    try { await actionMutation.mutateAsync({data:{peers,action,trash:filter==='trash'}});setChecked(new Set());
      if(['trash','restore','delete'].includes(action)){setSelected(null);setMessages([]);openVersion.current++;}
      await load();toast.success(action==='trash'?'In den Papierkorb verschoben':action==='restore'?'Wiederhergestellt':action==='delete'?'Endgültig gelöscht':'Gelesen-Status gespeichert');
    }catch(e:any){toast.error(e?.message??'Aktion fehlgeschlagen');}
  };
  const manageFolder = async (action:()=>Promise<unknown>) => {try{await action();await loadFolders();}catch(e:any){toast.error(e?.message??'Ordner konnte nicht gespeichert werden.');}};
  const moveChecked = async (folderId:string|null) => {
    const peers=checked.size?[...checked]:selected?[selected.peer]:[];
    try{for(const peer of peers)await assignFolderFn({data:{peer,folderId:folderId==='none'?null:folderId}});setChecked(new Set());await loadFolders();await load();toast.success('Ordner gespeichert');}catch(e:any){toast.error(e?.message??'Verschieben fehlgeschlagen');}
  };

  const draftWithAi = async (opts?: { instruction?: string; snippetBody?: string; refine?: RefineMode }) => {
    if (!selected || generatingAi) return;
    setGeneratingAi(true);
    try {
      const res = await mailAiFn({
        data: {
          peer: selected.peer,
          tenantId: selected.tenant_id ?? (pickTenant || null),
          applicationId: selected.application_id ?? null,
          profileId: selected.profile_id ?? null,
          instruction: opts?.instruction,
          snippetBody: opts?.snippetBody,
          currentDraft: opts?.refine ? text : undefined,
          refine: opts?.refine,
        },
      });
      if (res.suggestion) { lastSuggestionRef.current = res.suggestion; setText(res.suggestion); }
      else toast.error((res as any).error ?? "Entwurf konnte nicht erstellt werden.");
    } catch (e: any) { toast.error(e?.message ?? "Entwurf fehlgeschlagen"); }
    finally { setGeneratingAi(false); }
  };

  const send = async () => {
    if (!selected) return;
    const tenantId = selected.tenant_id ?? pickTenant;
    if (!tenantId) { toast.error("Bitte zuerst die Firma wählen, über die geantwortet wird."); return; }
    setSending(true);
    try {
      await sendWithOverride((override) => sendFn({ data: { to: selected.peer, tenantId, subject, text, profileId: selected.profile_id, applicationId: selected.application_id, override, attachments: files.map(({ name, type, data }) => ({ name, type, data })) } }));
      if (lastSuggestionRef.current && lastSuggestionRef.current.trim() !== text.trim()) {
        void logCorrectionFn({ data: { targetUserId: null, suggestion: lastSuggestionRef.current.slice(0, 6000), finalText: text.slice(0, 6000) } }).catch(() => {});
      }
      lastSuggestionRef.current = null;
      if (autoMoveContractFolder) {
        const contractFolder = folders.find((f) => /arbeitsvertrag/i.test(f.name));
        if (contractFolder) {
          await assignFolderFn({ data: { peer: selected.peer, folderId: contractFolder.id } }).catch(() => {});
          setFolderByPeer((m) => ({ ...m, [normalizeMailAddress(selected.peer)]: contractFolder.id }));
        }
      }
      toast.success("Antwort gesendet");
      setText("");
      setFiles([]);
      setAutoMoveContractFolder(false);
      await open(selected);
      await load();
    } catch (e: any) { toast.error(e?.message ?? "Senden fehlgeschlagen"); }
    finally { setSending(false); }
  };

  const markHandled = async (handled: boolean) => {
    if (!selected) return;
    await handledFn({ data: { peer: selected.peer, handled } });
    await load();
  };

  return (
    <div data-wide-page className="p-4 md:p-6 flex flex-col gap-4 md:min-h-[calc(100dvh-7.5rem)]">
      <div className="flex items-end justify-between flex-wrap gap-3">
        <div className="min-w-0">
          <h1 className="text-3xl font-heading font-semibold tracking-tight">Postfach</h1>
          <p className="text-sm text-muted-foreground">E-Mails mit Leads, Bewerbern und Mitarbeitern an einem Ort.</p>
        </div>
        {isAdmin && <div className="flex gap-2">
          <Button variant="outline" onClick={() => sync(true)} disabled={syncing} className="rounded-full gap-2">
            <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} /><span>Neue Mails abrufen</span>
          </Button>
          <Button onClick={() => setComposeOpen(true)} className="rounded-full gap-2"><PenSquare className="h-4 w-4" />Neue Nachricht</Button>
        </div>}
      </div>

      {syncNotice && <p role={syncNotice.error ? "alert" : "status"} className={`text-sm break-words ${syncNotice.error ? "text-destructive" : "text-muted-foreground"}`}>{syncNotice.text}</p>}

      <div className="rounded-2xl border border-border bg-card overflow-hidden shadow-sm flex-1 flex flex-col">
        <div className="flex flex-wrap gap-2 items-center p-3 border-b border-border bg-muted/20">
          <input type="checkbox" aria-label="Alle sichtbaren Unterhaltungen auswählen" checked={Boolean(threads?.length)&&checked.size===(threads?.length??0)} onChange={e=>setChecked(e.target.checked?new Set((threads??[]).map(t=>t.peer)):new Set())}/>
          <span className="text-xs text-muted-foreground">{checked.size?`${checked.size} ausgewählt`:'Auswahl'}</span>
          <Button size="sm" variant="ghost" disabled={actionMutation.isPending||(!checked.size&&!selected)} onClick={()=>applyAction('read')}><MailOpen className="h-4 w-4 mr-1"/>Gelesen</Button>
          <Button size="sm" variant="ghost" disabled={actionMutation.isPending||(!checked.size&&!selected)} onClick={()=>applyAction('unread')}><Mail className="h-4 w-4 mr-1"/>Ungelesen</Button>
          {filter==='trash'?<><Button size="sm" variant="ghost" disabled={actionMutation.isPending||(!checked.size&&!selected)} onClick={()=>applyAction('restore')}><Undo2 className="h-4 w-4 mr-1"/>Wiederherstellen</Button><Button size="sm" variant="ghost" disabled={actionMutation.isPending||(!checked.size&&!selected)} onClick={()=>applyAction('delete')}><Trash2 className="h-4 w-4 mr-1"/>Endgültig löschen</Button></>:<><Button size="sm" variant="ghost" disabled={actionMutation.isPending||(!checked.size&&!selected)} onClick={()=>applyAction('trash')}><Trash2 className="h-4 w-4 mr-1"/>Löschen</Button><select aria-label="Auswahl verschieben" value="" disabled={!checked.size&&!selected} onChange={e=>void moveChecked(e.target.value||null)} className="text-xs border rounded-md px-2 h-8 bg-background"><option value="" disabled>In Ordner verschieben…</option><option value="none">Kein eigener Ordner</option>{folders.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select></>}
          <div className="relative w-full sm:w-64 ml-auto"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground"/><Input aria-label="Postfach durchsuchen" className="pl-9" placeholder="Absender, Betreff, Inhalt…" value={q} onChange={e=>{setOffset(0);navigate({to:'.',search:{filter,...(activeFolderId?{folder:activeFolderId}:{}),...(e.target.value?{q:e.target.value}:{})},replace:true});}}/></div>
        </div>
        <div className="grid flex-1 md:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[220px_380px_minmax(0,1fr)]">
          <MailboxFolders filter={filter} folder={activeFolderId} folders={folders} counts={folderCounts} unread={unreadTotal} onSelect={selectFolder}
            onCreate={()=>{const name=window.prompt('Name des neuen Ordners');if(name?.trim())void manageFolder(()=>createFolderFn({data:{name:name.trim()}}));}}
            onRename={f=>{const name=window.prompt('Ordner umbenennen',f.name);if(name?.trim())void manageFolder(()=>renameFolderFn({data:{id:f.id,name:name.trim()}}));}}
            onDelete={f=>{if(window.confirm(`Ordner „${f.name}“ entfernen? Nachrichten bleiben erhalten.`))void manageFolder(async()=>{await deleteFolderFn({data:{id:f.id}});if(activeFolderId===f.id)selectFolder('received',null);});}}/>
          <div className={`${selected?'hidden md:flex':'flex'} flex-col min-w-0 md:border-r border-border`}><MailboxThreadList threads={threads??[]} selected={selected?.peer??null} checked={checked} onToggle={peer=>setChecked(prev=>{const n=new Set(prev);n.has(peer)?n.delete(peer):n.add(peer);return n;})} onOpen={open} loading={listLoading} error={listError} total={total} offset={offset} onPage={value=>{setOffset(value);setChecked(new Set());}}/></div>
        <div className={`${selected ? "" : "hidden md:block"} min-w-0 bg-card p-4 md:p-5 space-y-4`}>
          {!selected && <p className="text-sm text-muted-foreground">Verlauf links auswählen oder eine neue Nachricht schreiben.</p>}
          {selected && (
            <>
              <Button variant="ghost" className="md:hidden gap-2" onClick={() => setSelected(null)}><ArrowLeft />Zurück zum Postfach</Button>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="min-w-0 break-words">
                  <div className="font-semibold">{selected.name}</div>
                  <div className="text-xs text-muted-foreground break-all">{selected.peer} · {selected.contact ? `Kontaktanfrage${selected.site ? ` über ${selected.site}` : ""}` : `E-Mail · ${KIND_LABEL[selected.kind] ?? ""}`}</div>
                  {isAdmin && (selected.profile_id || selected.application_id) && (
                    <Link to="/admin/personen/$id" params={{ id: selected.profile_id ?? selected.application_id }} className="text-xs text-primary underline">Profil öffnen</Link>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {isAdmin && folders.length > 0 && (
                    <select
                      aria-label="Fach zuordnen"
                      value={folderByPeer[normalizeMailAddress(selected.peer)] ?? ""}
                      onChange={async (e) => {
                        const fid = e.target.value || null;
                        await assignFolderFn({ data: { peer: selected.peer, folderId: fid } });
                        setFolderByPeer((m) => {
                          const next = { ...m };
                          const k = normalizeMailAddress(selected.peer);
                          if (fid) next[k] = fid; else delete next[k];
                          return next;
                        });
                      }}
                      className="h-8 rounded-full border border-input bg-background px-3 text-xs"
                    >
                      <option value="">Kein Fach</option>
                      {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                    </select>
                  )}
                  {isAdmin && (
                    <Button size="sm" variant="outline" className="rounded-full gap-1.5" onClick={() => setContractOpen(true)}>
                      <FileText className="h-4 w-4" /><span>Arbeitsvertrag erstellen</span>
                    </Button>
                  )}
                  <Button size="sm" variant="outline" className="rounded-full" onClick={() => markHandled(true)}>Als erledigt markieren</Button>
                  <Button size="sm" variant="ghost" className="rounded-full" onClick={() => markHandled(false)}>Wieder offen</Button>
                </div>
              </div>
              {messageError&&<p role="alert" className="text-sm text-destructive">{messageError}</p>}
              {messageLoading&&<p role="status" className="text-sm text-muted-foreground">Nachrichten laden…</p>}
              {hasOlder&&<Button variant="outline" size="sm" disabled={messageLoading} onClick={older}>Ältere Nachrichten laden</Button>}
              <div className="space-y-3 max-h-[62vh] overflow-auto pr-1">
                {messages.map((m) => (
                  <div key={m.id} className={`rounded-xl border p-4 text-sm ${m.direction === "in" ? "border-border bg-background" : "border-primary/20 bg-primary/5"}`}>
                    <div className="text-xs opacity-70 mb-1">
                      {m.direction === "in" ? (m.kind === "contact" || /^Kontaktanfrage über /.test(String(m.subject ?? "")) ? "Kontaktanfrage" : "Eingang") : "Gesendet"} · {new Date(m.created_at).toLocaleString("de-DE")} · {m.subject}
                    </div>
                    <div className="whitespace-pre-wrap break-words">{m.body_text}</div>
                    <AttachmentList items={m.attachments} />
                    {m.direction === "out" && (
                      <div className="mt-1 text-xs opacity-80" title="Geöffnet ist ein Anhaltspunkt, kein sicherer Lesebeweis.">
                        {m.bounced_at ? "Unzustellbar" : m.opened_at ? `Geöffnet ${new Date(m.opened_at).toLocaleString("de-DE")}${m.open_count > 1 ? ` (${m.open_count}×)` : ""}` : m.delivered_at ? "Zugestellt" : "Gesendet"}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              {filter!=='trash'&&<div className="space-y-2 border-t border-border pt-3">
                <AiReplyTools
                  peerKey={normalizeMailAddress(selected.peer)}
                  canEdit={isAdmin}
                  generating={generatingAi}
                  hasDraft={Boolean(text.trim())}
                  onGenerate={(opts) => void draftWithAi(opts)}
                />
                <MailTemplatePicker tenantId={selected.tenant_id ?? (pickTenant || null)} keepSubject
                  vars={{ Vorname: String(selected.name ?? "").split(" ")[0] ?? "", Nachname: String(selected.name ?? "").split(" ").slice(1).join(" "), Firma: senders.find((x) => x.tenant_id === (selected.tenant_id ?? pickTenant))?.name ?? "" }}
                  onApply={(_s, body) => setText(body)} />
                <Input aria-label="Betreff der Antwort" value={subject} onChange={(e) => setSubject(e.target.value)} />
                <AutoGrowTextarea minRows={6} maxHeight="50vh" placeholder="Antwort schreiben … (Signatur wird automatisch angehängt)" value={text} onChange={(e) => setText(e.target.value)} />
                {!selected.tenant_id && (
                  <select aria-label="Firma wählen" value={pickTenant} onChange={(e) => setPickTenant(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="">Firma wählen …</option>
                    {senders.map((s) => <option key={s.tenant_id} value={s.tenant_id}>{s.name}</option>)}
                  </select>
                )}
                <AttachmentPicker value={files} onChange={setFiles} />
                <Button onClick={send} disabled={sending || !text.trim()} className="rounded-full">
                  <span>{sending ? "Wird gesendet …" : "Antwort senden"}</span>
                </Button>
              </div>}
            </>
          )}
        </div>
      </div>

      </div>
      <ComposeMailDialog open={composeOpen} onOpenChange={setComposeOpen} onSent={load} />
      <PostfachContractDialog
        open={contractOpen}
        onOpenChange={setContractOpen}
        peer={selected?.peer ?? ""}
        tenantId={selected?.tenant_id ?? (pickTenant || null)}
        applicationId={selected?.application_id ?? null}
        profileId={selected?.profile_id ?? null}
        onAttach={(file, autoMove) => { setFiles((prev) => [...prev, file]); setAutoMoveContractFolder(autoMove); }}
      />
    </div>
  );
}
