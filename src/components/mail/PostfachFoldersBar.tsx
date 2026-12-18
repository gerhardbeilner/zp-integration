import { useState } from "react";
import { FolderPlus, Trash2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

export type MailFolder = { id: string; name: string; color: string; sort: number };

interface Props {
  folders: MailFolder[];
  activeFolderId: string | null;
  counts: Record<string, number>;
  canEdit: boolean;
  onSelect: (id: string | null) => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (id: string, name: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function PostfachFoldersBar({ folders, activeFolderId, counts, canEdit, onSelect, onCreate, onRename, onDelete }: Props) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");

  const submitNew = async () => {
    const n = newName.trim();
    if (!n) { setAdding(false); return; }
    await onCreate(n);
    setNewName("");
    setAdding(false);
  };

  const submitRename = async (id: string) => {
    const n = editName.trim();
    setEditId(null);
    if (!n) return;
    await onRename(id, n);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onSelect(null)}
        className={`h-8 px-3 rounded-full text-xs font-medium border transition-colors ${!activeFolderId ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-accent"}`}
      >
        Alle Fächer
      </button>
      {folders.map((f) => (
        <div key={f.id} className="inline-flex items-center">
          {editId === f.id ? (
            <div className="inline-flex items-center gap-1 bg-card border border-border rounded-full px-2 py-0.5">
              <Input
                autoFocus
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") void submitRename(f.id); if (e.key === "Escape") setEditId(null); }}
                className="h-6 w-32 text-xs px-1.5 py-0 border-0 focus-visible:ring-0"
              />
              <button type="button" onClick={() => void submitRename(f.id)} className="text-primary"><Check className="h-3.5 w-3.5" /></button>
              <button type="button" onClick={() => setEditId(null)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
            </div>
          ) : (
            <div className={`inline-flex items-center gap-1.5 h-8 pl-2.5 pr-1.5 rounded-full text-xs font-medium border transition-colors ${activeFolderId === f.id ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-accent"}`}>
              <button
                type="button"
                onClick={() => onSelect(activeFolderId === f.id ? null : f.id)}
                onDoubleClick={() => { if (!canEdit) return; setEditId(f.id); setEditName(f.name); }}
                title={canEdit ? "Klick = filtern · Doppelklick = umbenennen" : "Klick = filtern"}
                className="inline-flex items-center gap-1.5"
              >
                <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: f.color }} />
                <span>{f.name}</span>
                {(counts[f.id] ?? 0) > 0 && (
                  <Badge variant={activeFolderId === f.id ? "secondary" : "outline"} className="h-4 px-1.5 text-[10px]">
                    {counts[f.id]}
                  </Badge>
                )}
              </button>
              {canEdit && (
                <button
                  type="button"
                  onClick={() => { if (window.confirm(`Fach „${f.name}“ löschen? E-Mails bleiben erhalten.`)) void onDelete(f.id); }}
                  title="Fach löschen"
                  className="p-0.5 rounded-full opacity-60 hover:opacity-100 hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
        </div>
      ))}
      {canEdit && (adding ? (
        <div className="inline-flex items-center gap-1 bg-card border border-border rounded-full px-2 py-0.5">
          <Input
            autoFocus
            placeholder="Neues Fach …"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void submitNew(); if (e.key === "Escape") setAdding(false); }}
            className="h-6 w-32 text-xs px-1.5 py-0 border-0 focus-visible:ring-0"
          />
          <button type="button" onClick={() => void submitNew()} className="text-primary"><Check className="h-3.5 w-3.5" /></button>
          <button type="button" onClick={() => setAdding(false)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
        </div>
      ) : (
        <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(true)} className="h-8 rounded-full text-xs gap-1">
          <FolderPlus className="h-3.5 w-3.5" /><span>Fach +</span>
        </Button>
      ))}
    </div>
  );
}