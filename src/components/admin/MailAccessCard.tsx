import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AtSign, KeyRound, Save } from "lucide-react";
import { loadMailSettings, saveTenantSender } from "@/lib/mail-settings.functions";
import { saveResendAccess } from "@/lib/lead-mailing.functions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const QUERY_KEY = ["mail-settings"];

type Company = {
  tenant_id: string; name: string; domain: string; sender_email: string | null; sender_name: string | null;
  active_email: string | null; active_name: string | null; active_source: "eigener" | "firma" | "standard" | null;
};

const SOURCE_LABEL = { eigener: "eigene Adresse", firma: "Kontakt-E-Mail der Firma", standard: "automatisch" } as const;

/** Der eine Resend-Zugang des Portals und der Absender jeder Firma. Gespeicherte Schlüssel werden nie wieder angezeigt. */
export function MailAccessCard() {
  const qc = useQueryClient();
  const load = useServerFn(loadMailSettings);
  const saveAccess = useServerFn(saveResendAccess);
  const [key, setKey] = useState("");
  const [secret, setSecret] = useState("");
  const settings = useQuery({ queryKey: QUERY_KEY, queryFn: () => load() });
  const refresh = () => void qc.invalidateQueries({ queryKey: QUERY_KEY });

  const keyMutation = useMutation({
    mutationFn: () => saveAccess({ data: { resend_api_key: key.trim() } }),
    onSuccess: () => { setKey(""); refresh(); toast.success("Resend-Schlüssel gespeichert"); },
    onError: (e) => toast.error(e.message),
  });
  const secretMutation = useMutation({
    mutationFn: () => saveAccess({ data: { resend_webhook_secret: secret.trim() } }),
    onSuccess: () => { setSecret(""); refresh(); toast.success("Webhook-Secret gespeichert"); },
    onError: (e) => toast.error(e.message),
  });

  const keyMasked = settings.data?.resendKeyMasked ?? null;
  const secretMasked = settings.data?.webhookSecretMasked ?? null;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><KeyRound className="h-4 w-4" />E-Mail-Zugang (Resend)</CardTitle>
          <CardDescription>Alle Mails des Portals laufen über diesen einen Zugang. Den Schlüssel erstellst du auf resend.com unter „API Keys“ mit „Full access“ für alle Domains.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 max-w-md">
          {settings.isPending && <p role="status" className="text-sm text-muted-foreground">Lade…</p>}
          {settings.error && <p role="alert" className="text-sm text-destructive">Der Stand konnte nicht geladen werden.</p>}
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (key.trim()) keyMutation.mutate(); }}>
            {settings.data && <p className="text-sm">{keyMasked ? <>Hinterlegt: <span className="font-mono">{keyMasked}</span></> : <span className="text-destructive">Noch kein Schlüssel hinterlegt – es werden keine Mails versendet.</span>}</p>}
            <div className="space-y-2">
              <Label htmlFor="resend-key">{keyMasked ? "Neuen Schlüssel eintragen" : "Resend-Schlüssel"}</Label>
              <Input id="resend-key" type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder="re_…" />
            </div>
            <Button type="submit" disabled={!key.trim() || keyMutation.isPending} className="gap-2"><Save className="h-4 w-4" />{keyMutation.isPending ? "Speichern…" : "Schlüssel speichern"}</Button>
          </form>
          <form className="space-y-3 border-t border-border pt-5" onSubmit={(e) => { e.preventDefault(); if (secret.trim()) secretMutation.mutate(); }}>
            <p className="text-sm font-medium">Zustell-Status (zugestellt, geöffnet, unzustellbar)</p>
            <p className="text-sm text-muted-foreground">Dafür legst du in Resend unter „Webhooks“ einen Webhook auf <span className="font-mono break-all">https://portalmitarbeiter.com/api/public/resend-webhook</span> an und trägst dessen „Signing Secret“ hier ein.</p>
            {settings.data && <p className="text-sm">{secretMasked ? <>Hinterlegt: <span className="font-mono">{secretMasked}</span></> : <span className="text-muted-foreground">Noch nicht hinterlegt – der Status bleibt bei „Gesendet“.</span>}</p>}
            <div className="space-y-2">
              <Label htmlFor="resend-webhook-secret">{secretMasked ? "Neues Signing Secret eintragen" : "Signing Secret"}</Label>
              <Input id="resend-webhook-secret" type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="whsec_…" />
            </div>
            <Button type="submit" variant="outline" disabled={!secret.trim() || secretMutation.isPending} className="gap-2"><Save className="h-4 w-4" />{secretMutation.isPending ? "Speichern…" : "Secret speichern"}</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2"><AtSign className="h-4 w-4" />Absender je Firma</CardTitle>
          <CardDescription>Jede Firma schreibt automatisch mit ihrer eigenen Adresse – auch die Mail zum Zurücksetzen des Passworts. Du musst hier nichts eintragen: ohne Eintrag gilt die Kontakt-E-Mail der Firma, sonst info@ ihrer Domain. Die Domain muss in Resend unter „Domains“ bestätigt sein.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {settings.data?.companies.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Firma angelegt.</p>}
          {settings.data?.companies.map((c) => <SenderRow key={c.tenant_id} company={c} onSaved={refresh} />)}
        </CardContent>
      </Card>
    </div>
  );
}

function SenderRow({ company, onSaved }: { company: Company; onSaved: () => void }) {
  const save = useServerFn(saveTenantSender);
  const [email, setEmail] = useState(company.sender_email ?? "");
  const [name, setName] = useState(company.sender_name ?? "");
  const mutation = useMutation({
    mutationFn: () => save({ data: { tenant_id: company.tenant_id, sender_email: email.trim() || null, sender_name: name.trim() || null } }),
    onSuccess: () => { onSaved(); toast.success(`Absender für ${company.name} gespeichert`); },
    onError: (e) => toast.error(e.message),
  });
  const changed = email.trim() !== (company.sender_email ?? "") || name.trim() !== (company.sender_name ?? "");
  const idBase = `sender-${company.tenant_id}`;
  return (
    <form className="rounded-lg border border-border p-4 space-y-3" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
      <div className="min-w-0">
        <p className="text-sm font-medium truncate">{company.name}</p>
        {company.active_email && company.active_source ? (
          <p className="text-sm break-all">Sendet als <span className="font-medium">{company.active_email}</span> <span className="text-xs text-muted-foreground">({SOURCE_LABEL[company.active_source]})</span></p>
        ) : (
          <p className="text-sm text-destructive">Kein Versand möglich – für diese Firma ist keine Domain hinterlegt.</p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">Nur ausfüllen, wenn diese Firma mit einer anderen Adresse senden soll.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idBase}-email`}>Andere Absender-Adresse (optional)</Label>
          <Input id={`${idBase}-email`} type="email" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="leer = automatisch" />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idBase}-name`}>Anderer Absender-Name (optional)</Label>
          <Input id={`${idBase}-name`} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder="leer = Firmenname" />
        </div>
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={!changed || mutation.isPending} className="gap-2"><Save className="h-4 w-4" />{mutation.isPending ? "Speichern…" : "Absender speichern"}</Button>
    </form>
  );
}
