import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, Loader2, Mail, MessageSquare, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  REMINDER_STAGES, REMINDER_TAGS, defaultReminderTemplate, renderReminderTemplate, smsSegments, unknownReminderTags,
  type ReminderVars,
} from "@/lib/mass-reminder";
import type { StuckStage } from "@/lib/onboarding-position";
import { cancelMassReminder, previewMassReminder, processMassReminderBatch, startMassReminder } from "@/lib/mass-reminder.functions";

const EXAMPLE_VARS: ReminderVars = {
  vorname: "Anna", nachname: "Beispiel", firma: "Ihre Firma", portal_link: "https://portal.example.de/login", was_fehlt: "die Unterschrift unter dem Arbeitsvertrag",
};

type Field = "subject" | "body" | "sms";
interface RunState { total: number; done: number; mails: number; sms: number; failed: number; skipped: number; finished: boolean; cancelled: boolean }

export function MassReminderDialog({ tenants }: { tenants: { id: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<StuckStage>("ohne_vertrag");
  const [tenantId, setTenantId] = useState("");
  const [useMail, setUseMail] = useState(true);
  const [useSms, setUseSms] = useState(true);
  const [tpl, setTpl] = useState(() => defaultReminderTemplate("ohne_vertrag"));
  const [lastField, setLastField] = useState<Field>("body");
  const [confirmed, setConfirmed] = useState(false);
  const [run, setRun] = useState<RunState | null>(null);
  const [error, setError] = useState("");
  const stopRef = useRef(false);
  const queryClient = useQueryClient();

  const preview = useServerFn(previewMassReminder);
  const start = useServerFn(startMassReminder);
  const batch = useServerFn(processMassReminderBatch);
  const cancel = useServerFn(cancelMassReminder);
  const startMutation = useMutation({ mutationFn: start, retry: false });
  const batchMutation = useMutation({ mutationFn: batch, retry: false });
  const cancelMutation = useMutation({ mutationFn: cancel, retry: false });

  const channels = useMemo(() => ({ mail: useMail, sms: useSms }), [useMail, useSms]);
  const previewQuery = useQuery({
    queryKey: ["mass-reminder-preview", stage, tenantId, useMail, useSms],
    queryFn: () => preview({ data: { stage, tenantId: tenantId || null, channels } }),
    enabled: open && !run,
    staleTime: 0,
  });
  const data = previewQuery.data;
  const summary = data?.summary;
  const running = !!run && !run.finished;

  // Anderer Filter oder Kanal = neue Empfängerliste → Bestätigung verfällt.
  useEffect(() => { setConfirmed(false); setError(""); }, [stage, tenantId, useMail, useSms]);

  function pickStage(next: StuckStage) {
    setStage(next);
    setTpl(defaultReminderTemplate(next));
  }

  function insertTag(tag: string) {
    const token = `{{${tag}}}`;
    setTpl((t) => ({ ...t, [lastField]: `${t[lastField]}${t[lastField] && !/\s$/.test(t[lastField]) ? " " : ""}${token}` }));
  }

  const vars = data?.firstVars ?? EXAMPLE_VARS;
  const unknown = unknownReminderTags(`${useMail ? `${tpl.subject}\n${tpl.body}` : ""}\n${useSms ? tpl.sms : ""}`);
  const smsPreview = renderReminderTemplate(tpl.sms, vars);
  const textsOk = (!useMail || (!!tpl.subject.trim() && !!tpl.body.trim())) && (!useSms || !!tpl.sms.trim()) && unknown.length === 0;
  const canSend = !!summary && summary.recipients > 0 && (useMail || useSms) && textsOk && confirmed && !running && !previewQuery.isFetching;

  async function send() {
    if (!canSend || !summary) return;
    setError("");
    stopRef.current = false;
    let campaignId = "";
    try {
      const created = await startMutation.mutateAsync({
        data: { stage, tenantId: tenantId || null, channels, subject: tpl.subject, body: tpl.body, smsBody: tpl.sms, confirmedRecipients: summary.recipients },
      });
      campaignId = created.campaignId;
      const state: RunState = { total: created.total, done: 0, mails: 0, sms: 0, failed: 0, skipped: 0, finished: false, cancelled: false };
      setRun({ ...state });
      for (;;) {
        if (stopRef.current) {
          await cancelMutation.mutateAsync({ data: { campaignId } });
          state.cancelled = true;
          break;
        }
        const res = await batchMutation.mutateAsync({ data: { campaignId } });
        state.mails += res.mails; state.sms += res.sms; state.failed += res.failed; state.skipped += res.skipped;
        state.done = state.total - res.remaining;
        setRun({ ...state });
        if (res.status !== "running" || res.remaining === 0) break;
        // Mail-Dienst bremst: kurz warten, die wartenden Empfänger bleiben in der Liste.
        if (res.rateLimited || res.processed === 0) await new Promise((r) => setTimeout(r, 2500));
      }
      state.finished = true;
      setRun({ ...state });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Versand unterbrochen. Bereits gesendete Nachrichten gehen nicht doppelt raus.");
      setRun((r) => (r ? { ...r, finished: true } : null));
      if (campaignId) await cancelMutation.mutateAsync({ data: { campaignId } }).catch(() => null);
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["mass-reminder-preview"] });
      await queryClient.invalidateQueries({ queryKey: ["mail-statuses"] });
    }
  }

  function reset() { setRun(null); setConfirmed(false); setError(""); }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!running) { setOpen(v); if (!v) reset(); } }}>
      <DialogTrigger asChild>
        <Button className="gap-2 h-11 shrink-0"><BellRing className="h-4 w-4" /><span className="hidden sm:inline">Reminder-Zentrale</span></Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[92dvh] overflow-y-auto" onInteractOutside={(e) => { if (running) e.preventDefault(); }} onEscapeKeyDown={(e) => { if (running) e.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>Reminder-Zentrale</DialogTitle>
          <DialogDescription>Alle anschreiben, die an derselben Stelle hängen – per E-Mail und SMS, mit persönlicher Ansprache.</DialogDescription>
        </DialogHeader>

        {run ? (
          <div className="space-y-4" aria-live="polite">
            <Progress value={run.total ? Math.round((run.done / run.total) * 100) : 0} />
            <p className="text-sm font-medium">
              {run.finished ? (run.cancelled ? "Versand gestoppt." : "Versand abgeschlossen.") : "Versand läuft – bitte dieses Fenster offen lassen."} {run.done} von {run.total} Empfängern verarbeitet.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-sm">
              <Stat label="E-Mails gesendet" value={run.mails} />
              <Stat label="SMS gesendet" value={run.sms} />
              <Stat label="Inzwischen erledigt" value={run.skipped} />
              <Stat label="Nicht zugestellt" value={run.failed} />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              {run.finished
                ? <Button onClick={reset}>Weiteren Reminder vorbereiten</Button>
                : <Button variant="outline" onClick={() => { stopRef.current = true; }}>Versand stoppen</Button>}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <Label>Wer soll erinnert werden?</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {REMINDER_STAGES.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => pickStage(s.key)}
                    aria-pressed={stage === s.key}
                    className={`rounded-lg border p-3 text-left transition-colors ${stage === s.key ? "border-primary bg-primary/10" : "border-border hover:bg-muted"}`}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium text-sm">{s.label}</span>
                      <span className="text-sm tabular-nums text-muted-foreground">{data ? data.stageCounts[s.key] : "…"}</span>
                    </span>
                    <span className="block text-xs text-muted-foreground mt-0.5">{s.hint}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-3 items-end">
              <div className="space-y-1.5">
                <Label htmlFor="mr-tenant">Firma</Label>
                <select id="mr-tenant" value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="">Alle Firmen</option>
                  {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
              <div className="flex items-center gap-4 h-10">
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={useMail} onCheckedChange={(v) => setUseMail(v === true)} /><Mail className="h-4 w-4" />E-Mail</label>
                <label className="flex items-center gap-2 text-sm"><Checkbox checked={useSms} onCheckedChange={(v) => setUseSms(v === true)} /><MessageSquare className="h-4 w-4" />SMS</label>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-muted-foreground mr-1">Platzhalter einfügen:</span>
                {REMINDER_TAGS.map((tag) => (
                  <button key={tag} type="button" onClick={() => insertTag(tag)} className="rounded-md border border-border bg-muted px-2 py-1 text-xs font-mono hover:bg-accent">{`{{${tag}}}`}</button>
                ))}
              </div>
              {useMail && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="mr-subject">Betreff</Label>
                    <Input id="mr-subject" value={tpl.subject} onFocus={() => setLastField("subject")} onChange={(e) => setTpl({ ...tpl, subject: e.target.value })} />
                    <Label htmlFor="mr-body">E-Mail-Text</Label>
                    <Textarea id="mr-body" rows={9} value={tpl.body} onFocus={() => setLastField("body")} onChange={(e) => setTpl({ ...tpl, body: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>So kommt die E-Mail an{data?.firstVars ? ` (${data.firstVars.vorname || "erste Person"})` : " (Beispiel)"}</Label>
                    <div className="rounded-lg border bg-muted/40 p-3 text-sm min-h-40">
                      <p className="font-semibold mb-2 break-words">{renderReminderTemplate(tpl.subject, vars)}</p>
                      <p className="whitespace-pre-wrap break-words">{renderReminderTemplate(tpl.body, vars)}</p>
                    </div>
                  </div>
                </div>
              )}
              {useSms && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="mr-sms">SMS-Text</Label>
                    <Textarea id="mr-sms" rows={3} value={tpl.sms} onFocus={() => setLastField("sms")} onChange={(e) => setTpl({ ...tpl, sms: e.target.value })} />
                  </div>
                  <div className="space-y-2">
                    <Label>So kommt die SMS an</Label>
                    <div className="rounded-lg border bg-muted/40 p-3 text-sm whitespace-pre-wrap break-words">{smsPreview}</div>
                    <p className="text-xs text-muted-foreground">{smsPreview.length} Zeichen · {smsSegments(smsPreview)} SMS-Teil(e) je Empfänger</p>
                  </div>
                </div>
              )}
              {unknown.length > 0 && <p className="text-sm text-destructive">Unbekannte Platzhalter: {unknown.map((u) => `{{${u}}}`).join(", ")}</p>}
            </div>

            <div className="rounded-lg border p-4 space-y-3" aria-live="polite">
              <div className="flex items-center justify-between gap-2">
                <p className="font-medium text-sm">Vor dem Versand prüfen</p>
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => previewQuery.refetch()} disabled={previewQuery.isFetching}>
                  {previewQuery.isFetching ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Neu zählen
                </Button>
              </div>
              {previewQuery.isError ? (
                <p className="text-sm text-destructive">Die Empfänger konnten nicht geladen werden. {previewQuery.error instanceof Error ? previewQuery.error.message : ""}</p>
              ) : !summary ? (
                <p className="text-sm text-muted-foreground">Empfänger werden gezählt…</p>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <Stat label="Empfänger" value={summary.recipients} strong />
                    <Stat label="E-Mails" value={summary.emails} strong />
                    <Stat label="SMS" value={summary.sms} strong />
                  </div>
                  {(summary.recentlyReminded > 0 || summary.unreachable > 0) && (
                    <p className="text-xs text-muted-foreground">
                      {summary.matched} Personen im Filter.
                      {summary.recentlyReminded > 0 && ` ${summary.recentlyReminded} wurden in den letzten 24 Stunden schon erinnert und bekommen nichts.`}
                      {summary.unreachable > 0 && ` ${summary.unreachable} sind über die gewählten Kanäle nicht erreichbar.`}
                    </p>
                  )}
                  {data && data.sample.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted-foreground">Empfänger ansehen{summary.matched > data.sample.length ? ` (erste ${data.sample.length})` : ""}</summary>
                      <ul className="mt-2 max-h-48 overflow-y-auto divide-y rounded-md border">
                        {data.sample.map((p, i) => (
                          <li key={`${p.email ?? p.phone ?? ""}-${i}`} className="px-3 py-1.5 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                            <span className="min-w-0 truncate">{p.name} <span className="text-muted-foreground">· {p.company}{p.note ? ` · ${p.note}` : ""}</span></span>
                            <span className="text-xs text-muted-foreground shrink-0">{[p.mail ? "Mail" : null, p.sms ? "SMS" : null].filter(Boolean).join(" + ") || "nichts"}</span>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox className="mt-0.5" checked={confirmed} disabled={summary.recipients === 0} onCheckedChange={(v) => setConfirmed(v === true)} />
                    <span>Ich habe geprüft: {summary.recipients} Empfänger, {summary.emails} E-Mails und {summary.sms} SMS gehen jetzt raus.</span>
                  </label>
                </>
              )}
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>Abbrechen</Button>
              <Button onClick={send} disabled={!canSend} className="gap-2">
                {startMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {summary ? `An ${summary.recipients} Empfänger senden` : "Senden"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <div className="rounded-md border bg-background px-3 py-2">
      <div className={`tabular-nums ${strong ? "text-2xl font-bold" : "text-lg font-semibold"}`}>{value}</div>
      <div className="text-xs text-muted-foreground">{label}</div>
    </div>
  );
}
