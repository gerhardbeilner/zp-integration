import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { toSenderId } from "@/lib/portal-reminders";

interface TenantSms { id: string; name: string; sms_enabled: boolean | null; sms_sender_name: string | null; sms_reply_number: string | null }

/** SMS-Versand pro Firma (Twilio): an/aus, Absendername, letzte gesendete SMS. */
export function CompanySmsSettings() {
  const [tenants, setTenants] = useState<TenantSms[]>([]);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});

  const load = async () => {
    const { data, error } = await (supabase as any)
      .from("tenants").select("id, name, sms_enabled, sms_sender_name, sms_reply_number").is("archived_at", null).order("name");
    if (error) { setMissing(true); return; }
    setTenants(data ?? []);
    setDrafts(Object.fromEntries((data ?? []).map((t: TenantSms) => [t.id, t.sms_sender_name ?? ""])));
    setReplyDrafts(Object.fromEntries((data ?? []).map((t: TenantSms) => [t.id, t.sms_reply_number ?? ""])));
  };
  useEffect(() => { void load(); }, []);

  const save = async (t: TenantSms, patch: Partial<TenantSms>) => {
    const { error } = await (supabase as any).from("tenants").update(patch).eq("id", t.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Gespeichert");
    void load();
  };

  if (missing) {
    return <Card className="p-4 text-sm text-muted-foreground">SMS-Versand ist noch nicht eingerichtet (Datenbank-Update ausstehend).</Card>;
  }

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h2 className="font-heading font-semibold text-foreground">SMS-Einstellungen pro Firma</h2>
        <p className="text-xs text-muted-foreground">Absendername: max. 11 Zeichen, nur Buchstaben und Ziffern. Mit Empfangsnummer können Empfänger antworten.</p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs text-muted-foreground">
              <th className="py-2 pr-2">Firma</th><th className="py-2 pr-2">Absendername</th><th className="py-2 pr-2">Empfangsnummer</th><th className="py-2 pr-2">Status</th><th className="py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {tenants.map((t) => (
              <tr key={t.id}>
                <td className="py-1.5 pr-2 font-medium whitespace-nowrap">{t.name}</td>
                <td className="py-1.5 pr-2"><Input className="h-8 w-36" placeholder={toSenderId(t.name)} maxLength={11} value={drafts[t.id] ?? ""}
                  onChange={(e) => setDrafts((d) => ({ ...d, [t.id]: e.target.value }))} aria-label={`Absendername ${t.name}`} /></td>
                <td className="py-1.5 pr-2"><Input className="h-8 w-44" placeholder="optional, +4915…" value={replyDrafts[t.id] ?? ""}
                  onChange={(e) => setReplyDrafts((d) => ({ ...d, [t.id]: e.target.value }))} aria-label={`Empfangsnummer ${t.name}`} /></td>
                <td className="py-1.5 pr-2">
                  <span className="flex items-center gap-2">
                    <Switch checked={!!t.sms_enabled} onCheckedChange={(v) => save(t, { sms_enabled: v })} aria-label={`SMS für ${t.name}`} />
                    <span className={`text-xs font-medium ${t.sms_enabled ? "text-emerald-500" : "text-muted-foreground"}`}>{t.sms_enabled ? "An" : "Aus"}</span>
                  </span>
                </td>
                <td className="py-1.5 text-right">
                  <Button size="sm" variant="outline" className="h-8" onClick={() => save(t, { sms_sender_name: (drafts[t.id] ?? "").trim() || null, sms_reply_number: (replyDrafts[t.id] ?? "").trim() || null })}>Speichern</Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
