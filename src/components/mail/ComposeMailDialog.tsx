import { useEffect, useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { getMailComposeContext, searchMailRecipients, sendPortalMail, resolveRecipientByEmail } from "@/lib/lead-mailing.functions";
import { MailTemplatePicker } from "@/components/mail/MailTemplatePicker";
import { MAIL_BLOCK_PREFIX } from "@/lib/lead-mailing";
import { AttachmentPicker, type PendingAttachment } from "@/components/mail/MailAttachments";
async function sendWithOverride(fn: (o: boolean) => Promise<unknown>) {
  try { return await fn(false); } catch (e: any) {
    const msg = String(e?.message ?? "");
    if (!msg.startsWith(MAIL_BLOCK_PREFIX)) throw e;
    const why = msg.slice(MAIL_BLOCK_PREFIX.length).trim();
    if (!window.confirm(`${why}\n\nSperre aufheben und trotzdem senden?`)) throw new Error("Nicht gesendet.");
    return await fn(true);
  }
}


export type MailRecipient = {
  type: "employee" | "applicant" | "free";
  name: string;
  email: string | null;
  profile_id: string | null;
  application_id: string | null;
  tenant_id: string | null;
};

const MAX_EXTRA_RECIPIENTS = 49;

/** Suchfeld für Bewerber, Mitarbeiter oder eine frei eingegebene E-Mail-Adresse. */
function RecipientSearch({ id, placeholder, onPick }: { id?: string; placeholder: string; onPick: (r: MailRecipient) => void }) {
  const searchFn = useServerFn(searchMailRecipients);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<MailRecipient[]>([]);

  useEffect(() => {
    if (query.trim().length < 2) { setResults([]); return; }
    const h = setTimeout(() => {
      searchFn({ data: { q: query.trim() } }).then((r) => setResults(r.results as MailRecipient[])).catch(() => setResults([]));
    }, 250);
    return () => clearTimeout(h);
  }, [query, searchFn]);

  const freeEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(query.trim()) ? query.trim().toLowerCase() : null;
  const pick = (r: MailRecipient) => { setQuery(""); setResults([]); onPick(r); };

  return (
    <div className="relative">
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      <Input id={id} className="pl-9" placeholder={placeholder} value={query} onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && freeEmail) { e.preventDefault(); pick({ type: "free", name: freeEmail, email: freeEmail, profile_id: null, application_id: null, tenant_id: null }); } }} />
      {(results.length > 0 || freeEmail) && (
        <div className="absolute z-10 mt-1 w-full rounded-2xl border border-border bg-popover p-1 max-h-60 overflow-auto">
          {freeEmail && (
            <button type="button" className="w-full text-left rounded-xl px-3 py-2 text-sm hover:bg-accent"
              onClick={() => pick({ type: "free", name: freeEmail, email: freeEmail, profile_id: null, application_id: null, tenant_id: null })}>
              An <b>{freeEmail}</b> schreiben
            </button>
          )}
          {results.map((r) => (
            <button key={`${r.type}-${r.profile_id ?? r.application_id}`} type="button" className="w-full text-left rounded-xl px-3 py-2 hover:bg-accent"
              onClick={() => pick(r)}>
              <div className="text-sm font-medium truncate">{r.name}</div>
              <div className="text-xs text-muted-foreground truncate">{r.type === "employee" ? "Mitarbeiter" : "Bewerber"} · {r.email}</div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ComposeMailDialog({ open, onOpenChange, profileId, userId, applicationId, initialRecipient, initialSubject, onSent }: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  profileId?: string;
  userId?: string;
  applicationId?: string;
  initialRecipient?: MailRecipient | null;
  initialSubject?: string;
  onSent?: () => void;
}) {
  const ctxFn = useServerFn(getMailComposeContext);
  const sendFn = useServerFn(sendPortalMail);
  const resolveFn = useServerFn(resolveRecipientByEmail);
  const [senders, setSenders] = useState<any[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [hasKey, setHasKey] = useState(true);
  const [recipient, setRecipient] = useState<MailRecipient | null>(null);
  const [extras, setExtras] = useState<MailRecipient[]>([]);
  const [showExtras, setShowExtras] = useState(false);
  const [tenantId, setTenantId] = useState("");
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [files, setFiles] = useState<PendingAttachment[]>([]);

  useEffect(() => {
    if (!open) return;
    setRecipient(initialRecipient ?? null);
    setSubject(initialSubject ?? "");
    setText("");
    setFiles([]);
    setExtras([]);
    setShowExtras(false);
    ctxFn({ data: { profileId, userId, applicationId } }).then((r) => {
      setSenders(r.senders);
      setHasKey(r.hasResendKey !== false);
      const ready = r.senders.filter((x: any) => x.sender_email);
      if (ready.length === 1) setTenantId((cur) => cur || ready[0].tenant_id);
      const rec = (r.recipient as MailRecipient | null) ?? initialRecipient ?? null;
      if (rec) setRecipient(rec);
      const t = rec?.tenant_id && r.senders.find((s: any) => s.tenant_id === rec.tenant_id);
      setTenantId((t || r.senders.find((s: any) => s.sender_email))?.tenant_id ?? "");
    }).catch((e) => toast.error(e?.message ?? "Laden fehlgeschlagen"));
  }, [open, profileId, userId, applicationId, initialRecipient, initialSubject, ctxFn]);

  const sender = useMemo(() => senders.find((s) => s.tenant_id === tenantId), [senders, tenantId]);
  const firstName = (recipient?.name ?? "").split(" ")[0] ?? "";
  const multi = extras.length > 0;
  const total = (recipient?.email ? 1 : 0) + extras.length;
  // Bei mehreren Empfängern darf kein fremder Name im gemeinsamen Text stehen.
  const nameInText = multi && recipient?.type !== "free" && firstName.length > 1 && `${subject}\n${text}`.includes(firstName);

  /** Frei eingegebene Adresse: bekannte Person dahinter nachschlagen. */
  const resolveFree = (email: string, apply: (m: MailRecipient) => void) => {
    resolveFn({ data: { email, tenantId: tenantId || null } }).then((r) => {
      if (r.match) { apply(r.match as MailRecipient); toast.success(`Erkannt: ${r.match.name} (${r.match.type === "employee" ? "Mitarbeiter" : "Bewerber"})`); }
      else toast.info("Keine Person gefunden – wird nur im Postfach gespeichert");
    }).catch(() => {});
  };

  const pickPrimary = (r: MailRecipient) => {
    const email = r.email?.toLowerCase();
    setExtras((xs) => xs.filter((x) => x.email?.toLowerCase() !== email));
    setRecipient(r);
    const t = senders.find((s) => s.tenant_id === r.tenant_id);
    if (t) setTenantId(t.tenant_id);
    if (r.type === "free" && email) resolveFree(email, setRecipient);
  };

  const addExtra = (r: MailRecipient) => {
    const email = r.email?.toLowerCase();
    if (!email) return;
    if (recipient?.email?.toLowerCase() === email || extras.some((x) => x.email?.toLowerCase() === email)) { toast.info("Diese Adresse ist bereits Empfänger."); return; }
    if (extras.length >= MAX_EXTRA_RECIPIENTS) { toast.error(`Höchstens ${MAX_EXTRA_RECIPIENTS + 1} Empfänger pro Nachricht.`); return; }
    setExtras((xs) => [...xs, r]);
    if (r.type === "free") resolveFree(email, (m) => setExtras((xs) => xs.map((x) => (x.email?.toLowerCase() === email ? m : x))));
  };

  const send = async () => {
    if (!recipient?.email || !tenantId) return;
    setSending(true);
    try {
      const res = await sendWithOverride((override) => sendFn({ data: {
        to: recipient.email!, toName: recipient.type === "free" ? null : recipient.name, tenantId, subject, text,
        profileId: recipient.profile_id, applicationId: recipient.application_id, override,
        recipients: extras.map((r) => ({ email: r.email!, name: r.type === "free" ? null : r.name, profileId: r.profile_id, applicationId: r.application_id })),
        attachments: files.map(({ name, type, data }) => ({ name, type, data })),
      } })) as { sent?: number; failed?: { email: string; error: string }[] };
      const failed = res?.failed ?? [];
      onSent?.();
      if (failed.length) {
        // Nur die nicht erreichten Empfänger bleiben für einen neuen Versuch stehen.
        const bad = new Set(failed.map((f) => f.email.toLowerCase()));
        const rest = [recipient, ...extras].filter((r) => r.email && bad.has(r.email.toLowerCase()));
        setRecipient(rest[0] ?? null);
        setExtras(rest.slice(1));
        setShowExtras(rest.length > 1);
        toast.warning(`${res.sent ?? 0} gesendet, ${failed.length} fehlgeschlagen: ${failed.map((f) => f.email).join(", ")}`, { description: failed[0]?.error });
        return;
      }
      toast.success(multi ? `${res?.sent ?? total} einzelne E-Mails gesendet` : "E-Mail gesendet");
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Senden fehlgeschlagen");
    } finally { setSending(false); }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Neue Nachricht</DialogTitle>
          <DialogDescription>{multi ? `${total} einzelne E-Mails mit Firmen-Signatur – jede nur an einen Empfänger.` : "Einzelne E-Mail mit Firmen-Signatur."} Antworten erscheinen im Postfach.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 min-w-0">
          <div className="space-y-1.5">
            <Label>An</Label>
            {recipient ? (
              <div className="flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-2 min-w-0">
                <span className="text-sm font-medium truncate">{recipient.name}</span>
                <span className="text-xs text-muted-foreground truncate">{recipient.email ?? "keine E-Mail-Adresse"}</span>
                <Button type="button" variant="ghost" size="icon" className="ml-auto h-7 w-7 rounded-full" aria-label="Empfänger entfernen" onClick={() => setRecipient(null)}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <RecipientSearch placeholder="Name oder E-Mail-Adresse" onPick={pickPrimary} />
            )}
          </div>
          {!showExtras && !multi ? (
            <Button type="button" variant="ghost" size="sm" className="-mt-1 h-8 px-2 text-xs text-muted-foreground" onClick={() => setShowExtras(true)}>
              <Plus className="h-3.5 w-3.5" /><span>BCC / Weitere Empfänger hinzufügen</span>
            </Button>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="mail-extra-recipients">BCC / Weitere Empfänger</Label>
              {multi && (
                <ul className="flex flex-wrap gap-1.5" aria-label="Weitere Empfänger">
                  {extras.map((r) => (
                    <li key={r.email} className="min-w-0 max-w-full">
                      <Badge variant="secondary" className="max-w-full gap-1 rounded-full py-1 pl-2.5 pr-1 font-medium">
                        <span className="truncate">{r.name}</span>
                        {r.email && r.email !== r.name && <span className="truncate font-normal text-muted-foreground">{r.email}</span>}
                        <button type="button" className="shrink-0 rounded-full p-0.5 hover:bg-background/60" aria-label={`${r.name} entfernen`}
                          onClick={() => setExtras((xs) => xs.filter((x) => x.email !== r.email))}>
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
              <RecipientSearch id="mail-extra-recipients" placeholder="Bewerber, Mitarbeiter oder E-Mail-Adresse hinzufügen" onPick={addExtra} />
              <p className="text-xs text-muted-foreground">
                Jeder Empfänger erhält eine eigene, separate E-Mail und sieht die anderen Empfänger nicht. {"{Vorname}"} und {"{Nachname}"} werden je Empfänger ersetzt.
              </p>
              {nameInText && (
                <p className="text-xs text-destructive">Im Text steht „{firstName}“ – alle Empfänger erhalten diesen Text. Bitte durch {"{Vorname}"} ersetzen.</p>
              )}
            </div>
          )}
          <div className="grid sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 min-w-0">
              <Label htmlFor="mail-sender">Absender (Firma)</Label>
              <select id="mail-sender" className="h-10 w-full rounded-md border border-input bg-transparent px-3 text-sm" value={tenantId} onChange={(e) => setTenantId(e.target.value)}>
                <option value="">Firma wählen …</option>
                {senders.filter((s) => showAll || s.sender_email).map((s) => (
                  <option key={s.tenant_id} value={s.tenant_id} disabled={!s.sender_email}>
                    {s.name}{s.sender_email ? ` – ${s.sender_email}` : " (kein Absender)"}
                  </option>
                ))}
              </select>
              {senders.length > 0 && !senders.some((s) => s.sender_email) && (
                <p className="text-xs text-destructive">Noch keine Absender-Adresse hinterlegt. <a href="/admin/tenants" className="underline">Zu Firmen & Domains</a></p>
              )}
              <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setShowAll((v) => !v)}>
                {showAll ? "Nur eingerichtete Firmen" : "Alle Firmen anzeigen"}
              </button>
            </div>
            <div className="space-y-1.5 min-w-0">
              <Label>Vorlage</Label>
              <MailTemplatePicker tenantId={tenantId || null} vars={multi
                ? { Vorname: "{Vorname}", Nachname: "{Nachname}", Firma: sender?.name ?? "" }
                : { Vorname: firstName, Nachname: (recipient?.name ?? "").split(" ").slice(1).join(" "), Firma: sender?.name ?? "" }}
                onApply={(subj, body) => { setSubject(subj); setText(body); }} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mail-subject">Betreff</Label>
            <Input id="mail-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mail-text">Nachricht</Label>
            <Textarea id="mail-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ihre Nachricht … (Signatur wird automatisch angehängt)" />
          </div>
          <AttachmentPicker value={files} onChange={setFiles} />
          {!hasKey && <p className="text-xs text-destructive">Kein Resend-Schlüssel gespeichert – unter Einstellungen → E-Mail hinterlegen.</p>}
          {sender && !sender.sender_email && <p className="text-xs text-destructive">Für diese Firma ist noch kein Absender unter Einstellungen → E-Mail hinterlegt.</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Abbrechen</Button>
          <Button onClick={send} disabled={sending || !hasKey || !recipient?.email || !tenantId || !subject.trim() || !text.trim()}>
            {sending && <Loader2 className="h-4 w-4 animate-spin" />}<span>{sending ? "Wird gesendet …" : multi ? `An ${total} Empfänger einzeln senden` : "Senden"}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
