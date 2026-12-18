import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Brain, Plus, Sparkles, Trash2, Loader2, Check, X } from "lucide-react";
import { toast } from "sonner";
import { listReplySnippets, saveReplySnippet, deleteReplySnippet, getContactMemory, saveContactMemory } from "@/lib/postfach-tools.functions";

export type RefineMode = "shorter" | "longer" | "formal" | "casual" | "followup";

interface Props {
  peerKey: string | null;
  canEdit: boolean;
  generating: boolean;
  hasDraft: boolean;
  onGenerate: (opts: { instruction?: string; snippetBody?: string; refine?: RefineMode }) => void;
}

const REFINES: { id: RefineMode; label: string }[] = [
  { id: "shorter", label: "Kürzer" },
  { id: "longer", label: "Ausführlicher" },
  { id: "formal", label: "Förmlicher" },
  { id: "casual", label: "Lockerer" },
  { id: "followup", label: "Nachhaken" },
];

export function AiReplyTools({ peerKey, canEdit, generating, hasDraft, onGenerate }: Props) {
  const listSnippetsFn = useServerFn(listReplySnippets);
  const saveSnippetFn = useServerFn(saveReplySnippet);
  const deleteSnippetFn = useServerFn(deleteReplySnippet);
  const getMemoryFn = useServerFn(getContactMemory);
  const saveMemoryFn = useServerFn(saveContactMemory);

  const [instruction, setInstruction] = useState("");
  const [snippets, setSnippets] = useState<{ id: string; name: string; body: string }[]>([]);
  const [addingSnippet, setAddingSnippet] = useState(false);
  const [newName, setNewName] = useState("");
  const [newBody, setNewBody] = useState("");
  const [renameId, setRenameId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState("");

  const [memoryOpen, setMemoryOpen] = useState(false);
  const [memory, setMemory] = useState("");
  const [savingMem, setSavingMem] = useState(false);

  useEffect(() => {
    listSnippetsFn().then(setSnippets).catch(() => {});
  }, [listSnippetsFn]);

  useEffect(() => {
    if (!peerKey) { setMemory(""); return; }
    getMemoryFn({ data: { peerKey } }).then((r) => setMemory(r.summary)).catch(() => {});
  }, [peerKey, getMemoryFn]);

  const handleSaveMemory = async () => {
    if (!peerKey) return;
    setSavingMem(true);
    try {
      await saveMemoryFn({ data: { peerKey, summary: memory } });
      toast.success("Erinnerung gespeichert");
    } catch (e: any) { toast.error(e?.message ?? "Speichern fehlgeschlagen"); }
    finally { setSavingMem(false); }
  };

  const handleAddSnippet = async () => {
    if (!newName.trim() || !newBody.trim()) return;
    try {
      const created = await saveSnippetFn({ data: { name: newName.trim(), body: newBody.trim() } });
      setSnippets((s) => [...s, created]);
      setNewName(""); setNewBody(""); setAddingSnippet(false);
    } catch (e: any) { toast.error(e?.message ?? "Baustein konnte nicht gespeichert werden"); }
  };

  const handleRenameSnippet = async (s: { id: string; name: string; body: string }) => {
    const n = renameVal.trim();
    setRenameId(null);
    if (!n || n === s.name) return;
    try {
      await saveSnippetFn({ data: { id: s.id, name: n, body: s.body } });
      setSnippets((list) => list.map((x) => (x.id === s.id ? { ...x, name: n } : x)));
    } catch (e: any) { toast.error(e?.message ?? "Umbenennen fehlgeschlagen"); }
  };

  const handleDeleteSnippet = async (id: string, name: string) => {
    if (!window.confirm(`Baustein „${name}“ löschen?`)) return;
    try {
      await deleteSnippetFn({ data: { id } });
      setSnippets((list) => list.filter((x) => x.id !== id));
    } catch (e: any) { toast.error(e?.message ?? "Löschen fehlgeschlagen"); }
  };

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Input
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onGenerate({ instruction: instruction.trim() || undefined }); } }}
          placeholder="Was soll rein? z. B. Termin Do 14 Uhr, Tätigkeit kurz erklären …"
          className="h-8 flex-1 min-w-[200px] text-xs bg-background"
        />
        <Button type="button" size="sm" onClick={() => onGenerate({ instruction: instruction.trim() || undefined })} disabled={generating} className="h-8 rounded-full gap-1.5 text-xs">
          {generating ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
          <span>{generating ? "Entwirft …" : "Antwort entwerfen"}</span>
        </Button>
        {peerKey && (
          <Button type="button" size="sm" variant={memoryOpen ? "secondary" : "outline"} onClick={() => setMemoryOpen((o) => !o)} className="h-8 rounded-full gap-1 text-xs" title="Was wir über diese Person wissen">
            <Brain className="h-3.5 w-3.5" /><span>Was wir wissen</span>
          </Button>
        )}
      </div>

      {memoryOpen && peerKey && (
        <div className="space-y-1.5 rounded-lg border border-border bg-card p-2.5">
          <div className="flex items-center justify-between text-xs font-medium">
            <span>Kanalübergreifende Erinnerung (Chat & Postfach)</span>
            {canEdit && (
              <Button type="button" size="sm" variant="outline" onClick={() => void handleSaveMemory()} disabled={savingMem} className="h-6 text-[11px] px-2">
                {savingMem ? "Speichert …" : "Speichern"}
              </Button>
            )}
          </div>
          <Textarea
            rows={3}
            value={memory}
            onChange={(e) => setMemory(e.target.value)}
            readOnly={!canEdit}
            placeholder="Noch keine Notiz. Wird nach Nachrichten aktualisiert oder hier manuell gepflegt."
            className="text-xs bg-background"
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[11px] text-muted-foreground mr-1">Bausteine:</span>
        {snippets.map((s) => (
          <div key={s.id} className="inline-flex items-center">
            {renameId === s.id ? (
              <div className="inline-flex items-center gap-1 bg-background border border-border rounded-full px-2 py-0.5">
                <Input autoFocus value={renameVal} onChange={(e) => setRenameVal(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void handleRenameSnippet(s); if (e.key === "Escape") setRenameId(null); }} className="h-5 w-28 text-[11px] px-1 border-0" />
                <button type="button" onClick={() => void handleRenameSnippet(s)} className="text-primary"><Check className="h-3 w-3" /></button>
                <button type="button" onClick={() => setRenameId(null)} className="text-muted-foreground"><X className="h-3 w-3" /></button>
              </div>
            ) : (
              <div className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] hover:bg-accent">
                <button
                  type="button"
                  disabled={generating}
                  onClick={() => onGenerate({ instruction: instruction.trim() || undefined, snippetBody: s.body })}
                  onDoubleClick={() => { if (!canEdit) return; setRenameId(s.id); setRenameVal(s.name); }}
                  title={`${s.body}${canEdit ? "\n(Doppelklick = umbenennen)" : ""}`}
                >
                  {s.name}
                </button>
                {canEdit && (
                  <button type="button" onClick={() => void handleDeleteSnippet(s.id, s.name)} className="opacity-50 hover:opacity-100 hover:text-destructive">
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {canEdit && !addingSnippet && (
          <button type="button" onClick={() => setAddingSnippet(true)} className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-border px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">
            <Plus className="h-3 w-3" />Neu
          </button>
        )}
      </div>

      {addingSnippet && (
        <div className="space-y-1.5 rounded-lg border border-border bg-card p-2">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Titel des Bausteins (z. B. Gehalt erklären)" className="h-7 text-xs" />
          <Textarea rows={2} value={newBody} onChange={(e) => setNewBody(e.target.value)} placeholder="Inhalt oder Stichpunkte für die KI …" className="text-xs" />
          <div className="flex justify-end gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={() => setAddingSnippet(false)} className="h-7 text-xs">Abbrechen</Button>
            <Button type="button" size="sm" onClick={() => void handleAddSnippet()} className="h-7 text-xs">Speichern</Button>
          </div>
        </div>
      )}

      {hasDraft && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <span className="text-[11px] text-muted-foreground mr-1">Feinschliff:</span>
          {REFINES.map((r) => (
            <button
              key={r.id}
              type="button"
              disabled={generating}
              onClick={() => onGenerate({ refine: r.id })}
              className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] hover:bg-accent disabled:opacity-50"
            >
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}