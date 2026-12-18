import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { mergeLeadFiles } from "@/lib/lead-text-parser";
import { importApplicantLead } from "@/lib/applicant-import.functions";
import type { ApplicantImportResult } from "@/lib/applicant-import";

export function ApplicantImportDialog({ tenants, onImported }: {
  tenants: { id: string; name: string }[]; onImported: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [tenantId, setTenantId] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<{ name: string; text: string }[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [processed, setProcessed] = useState(0);
  const [results, setResults] = useState<ApplicantImportResult[]>([]);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  const run = useServerFn(importApplicantLead);
  const mutation = useMutation({ mutationFn: run, retry: false });
  const parsed = useMemo(() => mergeLeadFiles([...files, ...(text.trim() ? [{ name: "Eingefügter Text", text }] : [])]), [files, text]);
  const rows = parsed.rows.filter((r) => r.firstName && r.lastName);
  const missingNames = parsed.rows.length - rows.length;
  const created = results.filter((r) => r.status === "created").length;
  const duplicates = results.filter((r) => r.status === "duplicate").length;
  const company = tenants.find((t) => t.id === tenantId)?.name ?? "";
  const resetPreview = () => { setResults([]); setProcessed(0); setConfirmed(false); setError(""); };

  async function start() {
    if (!tenantId || !confirmed || !rows.length || running) return;
    setRunning(true); setError(""); setResults([]); setProcessed(0);
    const fileName = files.map((f) => f.name).join(", ").slice(0, 300) || "Eingefügter Text";
    const completed: ApplicantImportResult[] = [];
    try {
      for (const row of rows) {
        const result = await mutation.mutateAsync({ data: { tenantId, fileName, consentConfirmed: true, row } });
        completed.push(result);
        setResults([...completed]); setProcessed(completed.length);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Import unterbrochen. Bereits verarbeitete Kontakte bleiben erhalten.");
    } finally {
      setRunning(false);
      await queryClient.invalidateQueries({ queryKey: ["mail-statuses"] });
      await onImported().catch(() => setError("Import verarbeitet. Bitte die Bewerberliste neu laden."));
    }
  }

  return <Dialog open={open} onOpenChange={(value) => { if (!running) setOpen(value); }}>
    <DialogTrigger asChild><Button variant="outline" className="gap-2 h-11"><Upload className="h-4 w-4" />Leads importieren</Button></DialogTrigger>
    <DialogContent className="max-w-3xl max-h-[90dvh] overflow-y-auto" onInteractOutside={(e) => { if (running) e.preventDefault(); }} onEscapeKeyDown={(e) => { if (running) e.preventDefault(); }}>
      <DialogHeader><DialogTitle>Leads direkt ins Portal importieren</DialogTitle><DialogDescription>
        Neue Kontakte erhalten ein Portal-Konto und Zugangsdaten per E-Mail und SMS. Vertrag und Ausweis folgen im Portal; die Mitarbeiter-Freischaltung bleibt manuell.
      </DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor="import-company">Firma</Label><select id="import-company" className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-sm" disabled={running} value={tenantId} onChange={(e) => { setTenantId(e.target.value); resetPreview(); }}>
        <option value="">Firma auswählen</option>{tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select></div>
      <div className="space-y-2"><Label htmlFor="import-files">CSV- oder Textdateien</Label><Input id="import-files" type="file" accept=".csv,.txt,.tsv" multiple disabled={running} onChange={async (e) => {
        const selected = Array.from(e.target.files ?? []);
        if (selected.some((f) => f.size > 5_000_000)) { setError("Bitte Dateien unter 5 MB verwenden."); return; }
        try { setFiles(await Promise.all(selected.map(async (f) => ({ name: f.name, text: await f.text() })))); resetPreview(); }
        catch { setError("Datei konnte nicht gelesen werden."); }
      }} />{files.length > 0 && <p className="text-xs text-muted-foreground">{files.map((f) => f.name).join(", ")}</p>}</div>
      <div className="space-y-2"><Label htmlFor="import-text">Oder Kontakte als Text einfügen</Label><Textarea id="import-text" rows={5} disabled={running} value={text} onChange={(e) => { setText(e.target.value); resetPreview(); }} placeholder="Vorname;Nachname;E-Mail;Telefon" /></div>
      <p className="text-sm text-muted-foreground">{rows.length} vollständige Kontakte · {parsed.duplicates} doppelte Adressen in der Liste · {parsed.invalid + missingNames} unvollständige/ungültige Einträge. CSV-Spalten werden anhand der Überschriften erkannt.</p>
      {rows.length > 0 && <div className="overflow-auto max-h-48 rounded-md border"><table className="w-full text-sm"><thead className="bg-muted"><tr><th className="p-2 text-left">Name</th><th className="p-2 text-left">E-Mail</th><th className="p-2 text-left">Telefon</th></tr></thead><tbody>{rows.slice(0, 20).map((r) => <tr key={r.email} className="border-t"><td className="p-2">{r.firstName} {r.lastName}</td><td className="p-2">{r.email}</td><td className="p-2">{r.phone || "Keine SMS möglich"}</td></tr>)}</tbody></table>{rows.length > 20 && <p className="p-2 text-xs">Vorschau: erste 20 Kontakte.</p>}</div>}
      <p className="text-sm text-muted-foreground">Vorhandene Bewerbungen werden firmenübergreifend übersprungen. Bestehende Konten, Passwörter und Chats werden nicht verändert. SMS setzt eine gültige Nummer und aktiviertes Twilio voraus.</p>
      <div className="flex items-start gap-3"><Checkbox id="import-consent" checked={confirmed} disabled={running} onCheckedChange={(v) => setConfirmed(v === true)} /><Label htmlFor="import-consent" className="text-sm leading-5">Diese Kontakte haben sich für die gewählte Firma beworben und dürfen per E-Mail/SMS kontaktiert werden. Ich bestätige die Kontoanlage und den sofortigen Versand.</Label></div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {(running || results.length > 0) && <div className="rounded-lg border bg-muted/40 p-3 space-y-2" aria-live="polite"><p className="text-sm font-medium">{processed} von {rows.length} verarbeitet · {created} Konten angelegt · {duplicates} vorhandene übersprungen</p><p className="text-sm">E-Mails: {results.filter((r) => r.mail === "sent").length} gesendet · SMS: {results.filter((r) => r.sms === "sent").length} gesendet</p>
        <div className="max-h-40 overflow-y-auto text-xs space-y-2">{results.filter((r) => r.note).map((r) => <p key={r.email}><strong>{r.email}:</strong> {r.note}</p>)}</div>
      </div>}
      <p className="text-xs text-muted-foreground">Während des Imports dieses Fenster geöffnet lassen. „Gesendet“ bedeutet vom Versanddienst angenommen, nicht garantiert zugestellt. Es werden keine zusätzlichen Reminder ausgelöst; die vorhandenen Portal-Erinnerungen bleiben zuständig.</p>
      <Button disabled={!tenantId || !confirmed || !rows.length || running || (processed === rows.length && processed > 0)} onClick={start} className="gap-2 h-auto min-h-11 whitespace-normal">
        {running ? <><Loader2 className="h-4 w-4 animate-spin" />Import läuft …</> : `${rows.length} Kontakte für ${company || "die gewählte Firma"} importieren & Zugang senden`}
      </Button>
    </DialogContent>
  </Dialog>;
}
