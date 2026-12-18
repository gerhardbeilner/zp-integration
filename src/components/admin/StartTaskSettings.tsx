import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

interface Row { id: string; name: string; start_task_template_id: string | null }
interface Tpl { id: string; title: string }

/** Startauftrag pro Firma: wird beim Freischalten automatisch einmal zugewiesen. */
export function StartTaskSettings() {
  const [rows, setRows] = useState<Row[]>([]);
  const [tpls, setTpls] = useState<Tpl[]>([]);
  const [missing, setMissing] = useState(false);

  const load = async () => {
    const sb = supabase as any;
    const [t, k] = await Promise.all([
      sb.from("tenants").select("id, name, start_task_template_id").is("archived_at", null).order("name"),
      sb.from("task_templates").select("id, title").eq("is_active", true).order("title"),
    ]);
    if (t.error) { setMissing(true); return; }
    setRows(t.data ?? []); setTpls(k.data ?? []);
  };
  useEffect(() => { void load(); }, []);

  const save = async (id: string, value: string) => {
    const { error } = await (supabase as any).from("tenants").update({ start_task_template_id: value || null }).eq("id", id);
    if (error) { toast.error(error.message); return; }
    toast.success("Startauftrag gespeichert"); void load();
  };

  if (missing) return <Card className="p-4 text-sm text-muted-foreground">Startauftrag: Datenbank-Update ausstehend.</Card>;

  return (
    <Card className="p-4 space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-foreground">Startauftrag pro Firma</h2>
        <p className="text-xs text-muted-foreground">Wird beim Freischalten automatisch zugewiesen. Die Freischaltungs-SMS und -Mail verlinken direkt darauf.</p>
      </div>
      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
            <span className="min-w-0 truncate text-sm">{r.name}{!r.start_task_template_id && <span className="ml-2 text-xs text-amber-500">kein Startauftrag</span>}</span>
            <select
              aria-label={`Startauftrag für ${r.name}`}
              className="h-8 max-w-[16rem] rounded-md border border-input bg-background px-2 text-sm"
              value={r.start_task_template_id ?? ""}
              onChange={(e) => void save(r.id, e.target.value)}
            >
              <option value="">– keiner –</option>
              {tpls.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          </div>
        ))}
      </div>
    </Card>
  );
}
