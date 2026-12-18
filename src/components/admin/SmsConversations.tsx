import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useServerFn } from "@tanstack/react-start";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Plus, RefreshCw, Send } from "lucide-react";
import { sendNewSms } from "@/lib/sms-reply.functions";
import { phoneTail } from "@/lib/sms-inbound";

interface Msg { id: string; dir: "in" | "out"; phone: string; tenant_id: string | null; body: string; status: string; created_at: string; optout?: boolean }
interface Tenant { id: string; name: string }

/** Posteingang für SMS: Gespräche pro Telefonnummer, gesendet + empfangen. */
export function SmsConversations() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [active, setActive] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [newMode, setNewMode] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newTenant, setNewTenant] = useState("");
  const [busy, setBusy] = useState(false);
  const send = useServerFn(sendNewSms);

  const load = async () => {
    const db = supabase as any;
    const [{ data: t }, { data: out }, { data: inc }] = await Promise.all([
      db.from("tenants").select("id, name").is("archived_at", null).order("name"),
      db.from("sms_outbound").select("id, to_number, tenant_id, body, status, created_at").order("created_at", { ascending: false }).limit(500),
      db.from("sms_inbound").select("id, from_number, tenant_id, body, is_optout, created_at").order("created_at", { ascending: false }).limit(500),
    ]);
    setTenants(t ?? []);
    setMsgs([
      ...(out ?? []).map((m: any) => ({ id: m.id, dir: "out" as const, phone: m.to_number, tenant_id: m.tenant_id, body: m.body, status: m.status, created_at: m.created_at })),
      ...(inc ?? []).map((m: any) => ({ id: m.id, dir: "in" as const, phone: m.from_number, tenant_id: m.tenant_id, body: m.body, status: "received", created_at: m.created_at, optout: m.is_optout })),
    ]);
  };
  useEffect(() => { void load(); const h = setInterval(load, 20000); return () => clearInterval(h); }, []);

  const convs = useMemo(() => {
    const map = new Map<string, { key: string; phone: string; tenant_id: string | null; items: Msg[]; unanswered: boolean }>();
    for (const m of msgs) {
      const key = phoneTail(m.phone) || m.phone;
      const c = map.get(key) ?? { key, phone: m.phone, tenant_id: m.tenant_id, items: [], unanswered: false };
      c.items.push(m);
      c.tenant_id ||= m.tenant_id;
      map.set(key, c);
    }
    const list = [...map.values()];
    for (const c of list) {
      c.items.sort((a, b) => a.created_at.localeCompare(b.created_at));
      c.unanswered = c.items[c.items.length - 1]?.dir === "in";
    }
    return list.sort((a, b) => String(b.items[b.items.length - 1]?.created_at).localeCompare(String(a.items[a.items.length - 1]?.created_at)));
  }, [msgs]);

  const conv = convs.find((c) => c.key === active) ?? null;
  const tName = (id: string | null) => tenants.find((t) => t.id === id)?.name ?? "ohne Firma";

  const submit = async () => {
    const phone = newMode ? newPhone : conv?.phone;
    const tenantId = newMode ? newTenant : conv?.tenant_id;
    if (!phone || !tenantId || !text.trim()) { toast.error("Firma, Nummer und Text angeben."); return; }
    setBusy(true);
    try {
      const r = await send({ data: { tenantId, phone, text } });
      if (r.status === "sent") toast.success("SMS gesendet");
      else toast.error(`Nicht gesendet (${"reason" in r ? r.reason : r.status})`);
      setText("");
      if (newMode) { setNewMode(false); setActive(phoneTail(phone) || phone); }
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Fehler"); }
    finally { setBusy(false); }
  };

  return (
    <div className="grid gap-3 md:grid-cols-[300px_minmax(0,1fr)] min-h-[60vh]">
      <Card className="p-2 space-y-1 md:max-h-[70vh] md:overflow-y-auto">
        <div className="flex gap-2 p-1">
          <Button size="sm" className="flex-1" onClick={() => { setNewMode(true); setActive(null); }}><Plus className="h-4 w-4 mr-1" />Neue SMS</Button>
          <Button size="sm" variant="outline" onClick={() => void load()} aria-label="Aktualisieren"><RefreshCw className="h-4 w-4" /></Button>
        </div>
        {convs.length === 0 && <p className="p-3 text-sm text-muted-foreground">Noch keine SMS.</p>}
        {convs.map((c) => {
          const last = c.items[c.items.length - 1];
          return (
            <button key={c.key} type="button" onClick={() => { setActive(c.key); setNewMode(false); }}
              className={`w-full rounded-lg px-3 py-2 text-left transition-colors ${active === c.key ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <span className="truncate text-sm font-medium">{c.phone}</span>
                {c.unanswered && <Badge variant="destructive" className="h-5 px-1.5">offen</Badge>}
              </div>
              <p className="truncate text-xs opacity-75">{tName(c.tenant_id)} · {last?.body}</p>
            </button>
          );
        })}
      </Card>
      <Card className="p-4 flex flex-col gap-3">
        {newMode ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <select className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={newTenant} onChange={(e) => setNewTenant(e.target.value)} aria-label="Firma">
              <option value="">Firma wählen…</option>
              {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <Input placeholder="Handynummer, z. B. 0151…" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} aria-label="Handynummer" />
          </div>
        ) : conv ? (
          <div className="border-b border-border pb-2">
            <p className="font-semibold">{conv.phone}</p>
            <p className="text-xs text-muted-foreground">{tName(conv.tenant_id)}</p>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Gespräch links auswählen oder „Neue SMS“ schreiben.</p>
        )}
        {conv && !newMode && (
          <div className="flex-1 space-y-2 overflow-y-auto max-h-[50vh]">
            {conv.items.map((m) => (
              <div key={m.id} className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${m.dir === "out" ? "ml-auto bg-primary text-primary-foreground" : "bg-muted"}`}>
                <p className="whitespace-pre-line break-words">{m.body}</p>
                <p className="mt-1 text-[10px] opacity-70">
                  {new Date(m.created_at).toLocaleString("de-DE")}
                  {m.dir === "out" && ` · ${m.status === "sent" ? "gesendet" : m.status === "failed" ? "fehlgeschlagen" : m.status === "skipped" ? "übersprungen" : m.status}`}
                  {m.optout && " · abgemeldet"}
                </p>
              </div>
            ))}
          </div>
        )}
        {(newMode || conv) && (
          <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 mt-auto">
            <Input placeholder="SMS schreiben…" maxLength={600} value={text} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} aria-label="SMS-Text" />
            <Button onClick={() => void submit()} disabled={busy}><Send className="h-4 w-4 mr-1" />Senden</Button>
          </div>
        )}
      </Card>
    </div>
  );
}
