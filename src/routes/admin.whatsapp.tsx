import { createFileRoute } from '@tanstack/react-router';
import { useServerFn } from '@tanstack/react-start';
import { useQuery,useMutation,useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { MessageCircle,Save } from 'lucide-react';
import { toast } from 'sonner';
import { listTenantSupport,saveTenantSupport,type TenantSupport } from '@/lib/whatsapp-support.functions';
import { buildSupportHref } from '@/lib/whatsapp-support';
import { resetWhatsAppSupportCache } from '@/hooks/use-whatsapp-support';
import { WhatsAppSupportCard } from '@/components/admin/WhatsAppSupportCard';
import { Card,CardContent,CardHeader,CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Button } from '@/components/ui/button';
export const Route=createFileRoute('/admin/whatsapp')({head:()=>({meta:[{title:'WhatsApp-Support – Admin-Portal'},{name:'description',content:'Support-Nummern und Begrüßungstexte pro Firma verwalten.'},{property:'og:title',content:'WhatsApp-Support – Admin-Portal'},{property:'og:description',content:'Support für Bewerber und Mitarbeiter.'},{property:'og:type',content:'website'},{name:'twitter:card',content:'summary'}]}),component:WhatsAppPage});
function WhatsAppPage(){
  const list=useServerFn(listTenantSupport);const query=useQuery({queryKey:['tenant-support'],queryFn:()=>list()});const [tenantId,setTenantId]=useState('');const selected=query.data?.find(t=>t.id===tenantId)??query.data?.[0];
  return <div className="p-4 sm:p-6 lg:p-8 max-w-4xl mx-auto space-y-6"><div><h1 className="text-2xl font-heading font-semibold flex gap-2 items-center"><MessageCircle className="h-6 w-6"/>WhatsApp-Support</h1><p className="text-sm text-muted-foreground mt-1">Jede Firma hat ihren eigenen Ansprechpartner. Der allgemeine Kontakt dient nur als Rückfall.</p></div>
    {query.isPending&&<p role="status">Firmen laden…</p>}{query.error&&<div role="alert"><p className="text-destructive text-sm">{query.error.message}</p><Button variant="outline" onClick={()=>query.refetch()}>Erneut versuchen</Button></div>}
    {!!query.data?.length&&<div className="space-y-2"><Label htmlFor="support-tenant">Firma</Label><select id="support-tenant" value={selected?.id??''} onChange={e=>setTenantId(e.target.value)} className="border border-input bg-background rounded-lg h-11 w-full px-3">{query.data.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>}
    {selected&&<CompanySupport key={`${selected.id}-${selected.whatsapp_number}-${selected.whatsapp_enabled}-${selected.whatsapp_greeting}`} tenant={selected}/>}
    <div className="space-y-2"><h2 className="text-base font-semibold">Allgemeiner Kontakt</h2><WhatsAppSupportCard/></div>
  </div>;
}
function CompanySupport({tenant}:{tenant:TenantSupport}){
  const [number,setNumber]=useState(tenant.whatsapp_number??'');const [greeting,setGreeting]=useState(tenant.whatsapp_greeting??'');const [enabled,setEnabled]=useState(tenant.whatsapp_enabled??Boolean(tenant.whatsapp_number));const save=useServerFn(saveTenantSupport);const qc=useQueryClient();
  const mutation=useMutation({mutationFn:save,onSuccess:()=>{resetWhatsAppSupportCache();qc.invalidateQueries({queryKey:['tenant-support']});toast.success('Firmen-Support gespeichert');},onError:e=>toast.error(e.message)});const href=buildSupportHref(number,greeting);
  return <Card><CardHeader><CardTitle className="text-base">{tenant.name}</CardTitle></CardHeader><CardContent className="space-y-4"><div className="flex items-center justify-between gap-3"><Label htmlFor="support-enabled">WhatsApp-Support anzeigen</Label><Switch id="support-enabled" checked={enabled} onCheckedChange={setEnabled}/></div>
    <div className="space-y-2"><Label htmlFor="support-number">WhatsApp-Nummer oder Link</Label><Input id="support-number" value={number} onChange={e=>setNumber(e.target.value)} placeholder="+49 … oder https://wa.me/…"/></div>
    <div className="space-y-2"><Label htmlFor="support-greeting">Begrüßungstext im WhatsApp-Chat</Label><Textarea id="support-greeting" value={greeting} onChange={e=>setGreeting(e.target.value)} maxLength={500} placeholder="Vorgefüllte Nachricht beim Öffnen des Chats"/></div>
    {href&&<a href={href} target="_blank" rel="noopener noreferrer" className="text-sm text-primary underline inline-block">WhatsApp-Vorschau öffnen</a>}
    <div><Button disabled={mutation.isPending||(enabled&&!href)} onClick={()=>mutation.mutate({data:{id:tenant.id,number,greeting,enabled}})} className="gap-2"><Save className="h-4 w-4"/>{mutation.isPending?'Speichern…':'Support speichern'}</Button></div>
    <p className="text-xs text-muted-foreground">Gilt im Portal. Bestehende Websites behalten ihre bisherigen Support-Einstellungen.</p>
  </CardContent></Card>;
}
