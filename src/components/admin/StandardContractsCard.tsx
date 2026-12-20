import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FileText, RotateCcw, Save } from "lucide-react";
import { loadStandardContracts, resetStandardContract, saveStandardContract } from "@/lib/standard-contracts.functions";
import { checkStandardContract, CONTRACT_PLACEHOLDERS, EMPLOYMENT_TYPES, resolveStandardTemplate, type EmploymentType } from "@/lib/contract-templates";
import { replacePlaceholders } from "@/lib/contract-utils";
import { ContractDocument } from "@/components/ContractDocument";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";

const QUERY_KEY = ["standard-contracts"];
const LABELS: Record<EmploymentType, string> = { minijob: "Minijob", teilzeit: "Teilzeit", vollzeit: "Vollzeit" };
const SAMPLE_COMPANY = { id: "sample", name: "Musterfirma GmbH", ceo: "Alex Muster", address: "Firmenweg 1, 20095 Hamburg", city: "Hamburg" };

/** Der eine Standardvertrag je Vertragsart. Er gilt für alle Firmen; die Firmendaten werden beim Anzeigen eingesetzt. */
export function StandardContractsCard() {
  const qc = useQueryClient();
  const load = useServerFn(loadStandardContracts);
  const save = useServerFn(saveStandardContract);
  const reset = useServerFn(resetStandardContract);
  const [type, setType] = useState<EmploymentType>("minijob");
  const [drafts, setDrafts] = useState<Partial<Record<EmploymentType, string>>>({});
  const [companyId, setCompanyId] = useState<string | null>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const contracts = useQuery({ queryKey: QUERY_KEY, queryFn: () => load() });

  const storedRow = contracts.data?.stored.find((row) => row.employment_type === type);
  const base = resolveStandardTemplate(storedRow?.content, type);
  const text = drafts[type] ?? base;
  const dirty = text !== base;
  const issues = checkStandardContract(text);
  const companies = contracts.data?.companies.length ? contracts.data.companies : [SAMPLE_COMPANY];
  const company = companies.find((c) => c.id === companyId) ?? companies[0] ?? SAMPLE_COMPANY;
  const preview = replacePlaceholders(text, {
    firstName: "Max", lastName: "Mustermann", address: "Musterstraße 1, 12345 Musterstadt", city: "Musterstadt",
    employmentType: type, companyName: company.name, companyCeoName: company.ceo,
    companyAddress: company.address, companyCity: company.city,
  });

  const setText = (value: string) => setDrafts((prev) => ({ ...prev, [type]: value }));
  const dropDraft = () => setDrafts((prev) => { const next = { ...prev }; delete next[type]; return next; });
  const done = async (message: string) => {
    await qc.invalidateQueries({ queryKey: QUERY_KEY });
    dropDraft();
    toast.success(message);
  };
  const saveMutation = useMutation({
    mutationFn: () => save({ data: { employment_type: type, content: text } }),
    onSuccess: () => done(`Standardvertrag ${LABELS[type]} gespeichert`),
    onError: (e) => toast.error(e.message),
  });
  const resetMutation = useMutation({
    mutationFn: () => reset({ data: { employment_type: type } }),
    onSuccess: () => done(`${LABELS[type]}: Original-Text gilt wieder`),
    onError: (e) => toast.error(e.message),
  });

  const insertPlaceholder = (key: string) => {
    const el = textRef.current;
    const token = `{{${key}}}`;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText(text.slice(0, start) + token + text.slice(end));
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(start + token.length, start + token.length); });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2"><FileText className="h-4 w-4" />Standardverträge</CardTitle>
        <CardDescription>
          Ein Vertragstext je Vertragsart, der für alle Firmen gilt. Firmenname, Anschrift und Geschäftsführer werden aus den Firmendaten eingesetzt.
          Bereits unterschriebene Verträge und individuell hinterlegte Verträge einzelner Personen ändern sich nicht.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs value={type} onValueChange={(value) => setType(value as EmploymentType)}>
          <TabsList>{EMPLOYMENT_TYPES.map((t) => <TabsTrigger key={t} value={t}>{LABELS[t]}{drafts[t] !== undefined && drafts[t] !== resolveStandardTemplate(contracts.data?.stored.find((row) => row.employment_type === t)?.content, t) ? " •" : ""}</TabsTrigger>)}</TabsList>
        </Tabs>
        {contracts.isPending && <p role="status" className="text-sm text-muted-foreground">Lade…</p>}
        {contracts.error && <p role="alert" className="text-sm text-destructive">Die Verträge konnten nicht geladen werden. Solange gilt für Bewerber der Original-Text des Portals.</p>}
        {contracts.data && <>
          <p className="text-sm text-muted-foreground" data-testid="contract-status">
            {storedRow
              ? `Eigener Text, zuletzt gespeichert am ${storedRow.updated_at ? new Date(storedRow.updated_at).toLocaleString("de-DE", { dateStyle: "medium", timeStyle: "short" }) : "–"}.`
              : "Es gilt der Original-Text des Portals."}
            {dirty && " Ungespeicherte Änderungen."}
          </p>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2 min-w-0">
              <Label htmlFor="standard-contract-text">Vertragstext {LABELS[type]}</Label>
              <Textarea id="standard-contract-text" ref={textRef} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="h-[60vh] min-h-80 font-mono text-xs leading-relaxed" />
            </div>
            <div className="space-y-2 min-w-0">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
                <Label htmlFor="standard-contract-company" className="truncate">Vorschau für Firma</Label>
                <Select value={company.id} onValueChange={setCompanyId}>
                  <SelectTrigger id="standard-contract-company" className="h-8 w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>{companies.map((c) => <SelectItem key={c.id} value={c.id}>{c.name || "Ohne Namen"}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div data-testid="contract-preview" className="h-[60vh] min-h-80 overflow-y-auto rounded-md border border-border bg-card p-5 sm:p-8"><ContractDocument content={preview} /></div>
            </div>
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">Platzhalter einfügen</p>
            <div className="flex flex-wrap gap-2">
              {CONTRACT_PLACEHOLDERS.map((p) => <Button key={p.key} type="button" variant="outline" size="sm" onClick={() => insertPlaceholder(p.key)} title={`{{${p.key}}}`}>{p.label}</Button>)}
            </div>
          </div>
          {issues.length > 0 && <ul role="alert" className="text-sm text-destructive list-disc pl-5 space-y-1">{issues.map((issue) => <li key={issue}>{issue}</li>)}</ul>}
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => saveMutation.mutate()} disabled={!dirty || issues.length > 0 || saveMutation.isPending} className="gap-2"><Save className="h-4 w-4" />{saveMutation.isPending ? "Speichern…" : `${LABELS[type]} speichern`}</Button>
            {dirty && <Button type="button" variant="ghost" onClick={dropDraft}>Änderungen verwerfen</Button>}
            {storedRow && <AlertDialog>
              <AlertDialogTrigger asChild><Button type="button" variant="outline" className="gap-2" disabled={resetMutation.isPending}><RotateCcw className="h-4 w-4" />Original-Text wiederherstellen</Button></AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader><AlertDialogTitle>Original-Text für {LABELS[type]} wiederherstellen?</AlertDialogTitle><AlertDialogDescription>Dein gespeicherter Text für {LABELS[type]} wird gelöscht. Neue Verträge nutzen danach wieder den Original-Text des Portals.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Abbrechen</AlertDialogCancel><AlertDialogAction onClick={() => resetMutation.mutate()}>Wiederherstellen</AlertDialogAction></AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>}
          </div>
        </>}
      </CardContent>
    </Card>
  );
}
