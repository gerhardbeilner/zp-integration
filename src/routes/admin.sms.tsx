import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, Link2, Loader2, Plus, RefreshCw, Smartphone, UserMinus, UserPlus, Wifi } from "lucide-react";
import {
  assignSimNumber, listSimNumbers, pollSimNumbersNow, releaseSimNumber, saveSimNumber, searchSimEmployees,
  setSimNumberActive, testSimNumber, type SimNumberRow,
} from "@/lib/sim-admin.functions";
import { extractSmsCode, type SimNumberState } from "@/lib/sim-codes";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const Route = createFileRoute("/admin/sms")({
  head: () => ({ meta: [
    { title: "SMS-Nummern – Admin-Portal" },
    { name: "description", content: "Anosim-Nummern anlegen, Mitarbeitern zuweisen und eingehende Codes sehen." },
    { property: "og:title", content: "SMS-Nummern – Admin-Portal" },
    { property: "og:description", content: "Nummern verwalten und SMS-Codes an Mitarbeiter weiterleiten." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: SimNumbersPage,
});

const SIM_KEY = ["sim-numbers"] as const;
const STATE_LABEL: Record<SimNumberState, string> = { frei: "Frei", vergeben: "Zugewiesen", abgelaufen: "Abgelaufen", inaktiv: "Stillgelegt" };
const STATE_VARIANT: Record<SimNumberState, "default" | "secondary" | "destructive" | "outline"> = { frei: "secondary", vergeben: "default", abgelaufen: "destructive", inaktiv: "outline" };
const time = (iso: string) => new Date(iso).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function SimNumbersPage() {
  const qc = useQueryClient();
  const list = useServerFn(listSimNumbers);
  const poll = useServerFn(pollSimNumbersNow);
  // Solange die Seite offen ist, alle 15 Sekunden neu laden – Codes sollen ohne Klick erscheinen.
  const query = useQuery({ queryKey: SIM_KEY, queryFn: () => list(), refetchInterval: 15000 });
  const [editing, setEditing] = useState<SimNumberRow | "new" | null>(null);
  const [assigning, setAssigning] = useState<SimNumberRow | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: SIM_KEY });
  const pollMutation = useMutation({
    mutationFn: () => poll(),
    onSuccess: (r) => {
      void refresh();
      if (r.failed) toast.error("Anosim konnte nicht vollständig abgerufen werden.");
      else toast.success(r.newMessages ? `${r.newMessages} neue SMS, ${r.forwarded} an Mitarbeiter weitergeleitet` : "Keine neuen SMS");
    },
    onError: (e) => toast.error(e.message),
  });

  const numbers = query.data?.numbers ?? [];
  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-3 items-start">
        <div className="min-w-0">
          <h1 className="text-2xl font-heading font-semibold flex items-center gap-2"><Smartphone className="h-6 w-6 shrink-0" />SMS-Nummern</h1>
          <p className="text-sm text-muted-foreground mt-1">Anosim-Link einfügen und die Nummer einem Mitarbeiter zuweisen. Jeder Code, der während der Zuweisung eingeht, landet sofort in seinem Chat.</p>
        </div>
        <div className="flex flex-wrap gap-2 justify-end">
          <Button variant="outline" onClick={() => pollMutation.mutate()} disabled={pollMutation.isPending} className="gap-2">
            {pollMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}Jetzt abrufen
          </Button>
          <Button onClick={() => setEditing("new")} className="gap-2"><Plus className="h-4 w-4" />Nummer hinzufügen</Button>
        </div>
      </div>

      {query.isPending && <p role="status" className="text-sm text-muted-foreground">Nummern laden…</p>}
      {query.error && (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">Die Nummern konnten nicht geladen werden.</p>
          <Button variant="outline" onClick={() => query.refetch()}>Erneut versuchen</Button>
        </div>
      )}
      {query.data && numbers.length === 0 && (
        <Card><CardContent className="py-10 text-center space-y-3">
          <p className="font-medium">Noch keine Nummer angelegt</p>
          <p className="text-sm text-muted-foreground">Füg den Link deiner ersten Anosim-Nummer ein – Nummer und Laufzeit kommen von selbst.</p>
          <Button onClick={() => setEditing("new")} className="gap-2"><Plus className="h-4 w-4" />Nummer hinzufügen</Button>
        </CardContent></Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {numbers.map((n) => <NumberCard key={n.id} n={n} onEdit={() => setEditing(n)} onAssign={() => setAssigning(n)} onChanged={refresh} />)}
      </div>

      {editing && <EditDialog row={editing === "new" ? null : editing} hasSharedKey={query.data?.hasSharedKey ?? false} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void refresh(); }} />}
      {assigning && <AssignDialog row={assigning} onClose={() => setAssigning(null)} onSaved={() => { setAssigning(null); void refresh(); }} />}
    </div>
  );
}

function NumberCard({ n, onEdit, onAssign, onChanged }: { n: SimNumberRow; onEdit: () => void; onAssign: () => void; onChanged: () => void }) {
  const release = useServerFn(releaseSimNumber);
  const setActive = useServerFn(setSimNumberActive);
  const test = useServerFn(testSimNumber);
  const releaseMutation = useMutation({ mutationFn: () => release({ data: { channelId: n.id } }), onSuccess: () => { toast.success("Nummer ist wieder frei"); onChanged(); }, onError: (e) => toast.error(e.message) });
  const activeMutation = useMutation({ mutationFn: (active: boolean) => setActive({ data: { id: n.id, active } }), onSuccess: () => onChanged(), onError: (e) => toast.error(e.message) });
  const testMutation = useMutation({ mutationFn: () => test({ data: { id: n.id } }), onSuccess: (r) => { if (r.ok) toast.success(r.note); else toast.error(r.note); onChanged(); }, onError: (e) => toast.error(e.message) });

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-start">
          <div className="min-w-0">
            <CardTitle className="text-base truncate">{n.label || "Ohne Bezeichnung"}</CardTitle>
            <p className="text-sm font-mono text-muted-foreground mt-0.5">{n.phoneNumber}</p>
          </div>
          <Badge variant={STATE_VARIANT[n.state]} className="shrink-0">{STATE_LABEL[n.state]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="rounded-lg border border-border p-3 text-sm">
          {n.assignment ? (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
              <div className="min-w-0">
                <p className="font-medium truncate">{n.assignment.name}</p>
                <p className="text-xs text-muted-foreground">seit {time(n.assignment.assignedAt)}{n.assignment.note ? ` · ${n.assignment.note}` : ""}</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => releaseMutation.mutate()} disabled={releaseMutation.isPending} className="gap-1.5 shrink-0"><UserMinus className="h-4 w-4" />Freigeben</Button>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 items-center">
              <p className="text-muted-foreground min-w-0">Niemandem zugewiesen</p>
              <Button size="sm" onClick={onAssign} disabled={n.state !== "frei"} className="gap-1.5 shrink-0"><UserPlus className="h-4 w-4" />Zuweisen</Button>
            </div>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-medium text-muted-foreground">Letzte SMS</p>
          {n.messages.length === 0 && <p className="text-sm text-muted-foreground">Noch keine SMS eingegangen.</p>}
          {n.messages.map((m) => {
            const code = extractSmsCode(m.body);
            return (
              <div key={m.id} className="rounded-lg bg-muted/50 px-3 py-2 text-sm">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="truncate min-w-0">{m.from || "Unbekannt"}</span><span className="shrink-0">{time(m.at)}</span>
                </div>
                {code && <p className="font-mono font-semibold text-base mt-0.5">{code}</p>}
                <p className="text-muted-foreground break-words">{m.body}</p>
              </div>
            );
          })}
        </div>

        {n.lastTestNote && <p className={`text-xs ${n.lastTestOk ? "text-muted-foreground" : "text-destructive"}`}>{n.lastTestNote}</p>}
        {n.expiresAt && <p className="text-xs text-muted-foreground">Gemietet bis {new Date(n.expiresAt).toLocaleDateString("de-DE")}{n.viaLink ? " (von Anosim übernommen)" : ""}</p>}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" variant="ghost" onClick={onEdit}>Bearbeiten</Button>
          <Button size="sm" variant="ghost" onClick={() => testMutation.mutate()} disabled={testMutation.isPending || !n.hasApiKey} className="gap-1.5"><Wifi className="h-4 w-4" />Verbindung testen</Button>
          <Button size="sm" variant="ghost" onClick={() => activeMutation.mutate(!n.isActive)} disabled={activeMutation.isPending}>{n.isActive ? "Stilllegen" : "Wieder aktivieren"}</Button>
        </div>
      </CardContent>
    </Card>
  );
}

function EditDialog({ row, hasSharedKey, onClose, onSaved }: { row: SimNumberRow | null; hasSharedKey: boolean; onClose: () => void; onSaved: () => void }) {
  const save = useServerFn(saveSimNumber);
  // Neu und Link-Nummern laufen über den Anosim-Link; alte Nummern behalten Nummer + Konto-Schlüssel.
  const [manual, setManual] = useState(!!row && !row.viaLink);
  const [link, setLink] = useState("");
  const [label, setLabel] = useState(row?.label ?? "");
  const [phone, setPhone] = useState(row?.phoneNumber ?? "");
  const [apiKey, setApiKey] = useState("");
  const [expires, setExpires] = useState(row?.expiresAt ? row.expiresAt.slice(0, 10) : "");
  const linkOptional = !!row?.viaLink;
  const mutation = useMutation({
    mutationFn: () => save({
      data: manual
        ? { ...(row ? { id: row.id } : {}), label, phoneNumber: phone, ...(apiKey.trim() ? { apiKey } : {}), expiresAt: expires || null }
        : { ...(row ? { id: row.id } : {}), label, ...(link.trim() ? { shareLink: link } : { phoneNumber: phone }) },
    }),
    onSuccess: (r) => { if (r.ok) { toast.success(row ? "Nummer gespeichert" : `${r.phoneNumber} hinzugefügt`); onSaved(); } else toast.error(r.error); },
    onError: (e) => toast.error(e.message),
  });
  const keyOptional = !!row || hasSharedKey;
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{row ? "Nummer bearbeiten" : "Nummer hinzufügen"}</DialogTitle>
          <DialogDescription>
            {manual ? "Die Nummer muss in deinem Anosim-Konto gemietet sein." : "Füg den Link ein, den Anosim dir zu der Nummer gibt. Nummer und Laufzeit werden automatisch übernommen."}
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); mutation.mutate(); }}>
          {!manual && (
            <div className="space-y-2">
              <Label htmlFor="sim-link" className="flex items-center gap-1.5"><Link2 className="h-3.5 w-3.5" />Anosim-Link</Label>
              <Input id="sim-link" value={link} onChange={(e) => setLink(e.target.value)} autoComplete="off" required={!linkOptional}
                placeholder={linkOptional ? "Leer lassen = bisherigen Link behalten" : "https://anosim.net/api/v1/orderbookingshare?token=…"} />
              {row?.viaLink && <p className="text-xs text-muted-foreground font-mono">{row.phoneNumber}</p>}
            </div>
          )}
          {manual && <div className="space-y-2"><Label htmlFor="sim-phone">Telefonnummer</Label><Input id="sim-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+49 151 …" inputMode="tel" required /></div>}
          <div className="space-y-2"><Label htmlFor="sim-label">Bezeichnung (optional)</Label><Input id="sim-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="z. B. Nummer 1" maxLength={80} /></div>
          {manual && (
            <>
              <div className="space-y-2">
                <Label htmlFor="sim-key" className="flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5" />Anosim-API-Schlüssel</Label>
                <Input id="sim-key" type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} required={!keyOptional} placeholder={keyOptional ? "Leer lassen = bisherigen Schlüssel behalten" : "Aus deinem Anosim-Konto"} />
              </div>
              <div className="space-y-2"><Label htmlFor="sim-expires">Gemietet bis (optional)</Label><Input id="sim-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} /></div>
            </>
          )}
          {!row && (
            <button type="button" onClick={() => setManual((m) => !m)} className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground">
              {manual ? "Lieber den Anosim-Link einfügen" : "Ich habe keinen Link, sondern einen Konto-Schlüssel"}
            </button>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Abbrechen</Button>
            <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? "Anosim wird abgefragt…" : row ? "Speichern" : "Hinzufügen"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({ row, onClose, onSaved }: { row: SimNumberRow; onClose: () => void; onSaved: () => void }) {
  const search = useServerFn(searchSimEmployees);
  const assign = useServerFn(assignSimNumber);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const [picked, setPicked] = useState<{ userId: string; name: string } | null>(null);
  const [note, setNote] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(term), 250); return () => clearTimeout(t); }, [term]);
  const results = useQuery({ queryKey: ["sim-employees", debounced], queryFn: () => search({ data: { q: debounced } }) });
  const mutation = useMutation({
    mutationFn: () => assign({ data: { channelId: row.id, userId: picked!.userId, ...(note.trim() ? { note } : {}) } }),
    onSuccess: (r) => { if (r.ok) { toast.success(`${row.phoneNumber} ist ${picked?.name ?? "dem Mitarbeiter"} zugewiesen`); onSaved(); } else toast.error(r.error); },
    onError: (e) => toast.error(e.message),
  });
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nummer zuweisen</DialogTitle>
          <DialogDescription>{row.phoneNumber} – ab jetzt eingehende Codes sieht der Mitarbeiter sofort in seinem Chat.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="sim-search">Mitarbeiter suchen</Label>
            <Input id="sim-search" value={term} onChange={(e) => { setTerm(e.target.value); setPicked(null); }} placeholder="Name eingeben" />
          </div>
          <div className="max-h-56 overflow-y-auto rounded-lg border border-border divide-y divide-border" role="listbox" aria-label="Mitarbeiter">
            {results.isPending && <p className="p-3 text-sm text-muted-foreground">Suche…</p>}
            {results.error && <p className="p-3 text-sm text-destructive">Mitarbeiter konnten nicht geladen werden.</p>}
            {results.data?.length === 0 && <p className="p-3 text-sm text-muted-foreground">Kein freigeschalteter Mitarbeiter gefunden.</p>}
            {results.data?.map((e) => (
              <button key={e.userId} type="button" role="option" aria-selected={picked?.userId === e.userId} onClick={() => setPicked(e)}
                className={`w-full text-left px-3 py-2 text-sm transition-colors ${picked?.userId === e.userId ? "bg-primary/10 text-foreground font-medium" : "hover:bg-muted/60"}`}>
                {e.name}
              </button>
            ))}
          </div>
          <div className="space-y-2"><Label htmlFor="sim-note">Notiz (optional)</Label><Input id="sim-note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="z. B. für welchen Auftrag" maxLength={200} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Abbrechen</Button>
          <Button onClick={() => mutation.mutate()} disabled={!picked || mutation.isPending}>{mutation.isPending ? "Zuweisen…" : "Zuweisen"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
