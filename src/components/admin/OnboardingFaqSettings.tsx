import { useEffect, useState, useCallback } from "react";
import { useServerFn } from "@tanstack/react-start";
import { listOnboardingFaqs, saveOnboardingFaq, deleteOnboardingFaq } from "@/lib/onboarding-faq.functions";
import type { OnboardingFaqItem } from "@/lib/onboarding-checks";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Plus, Save, Trash2, ArrowUp, ArrowDown } from "lucide-react";

export function AdminFaqPage() {
  const fetchFaqs = useServerFn(listOnboardingFaqs);
  const saveFaq = useServerFn(saveOnboardingFaq);
  const removeFaq = useServerFn(deleteOnboardingFaq);
  const { toast } = useToast();

  const [items, setItems] = useState<OnboardingFaqItem[]>([]);
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [editing, setEditing] = useState<OnboardingFaqItem | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [faqs, tRes] = await Promise.all([
      fetchFaqs({ data: { includeInactive: true } }),
      supabase.from("tenants").select("id, name").is("archived_at", null).order("name"),
    ]);
    setItems(faqs);
    setTenants((tRes.data ?? []) as any);
  }, [fetchFaqs]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSave = async () => {
    if (!editing) return;
    setSaving(true);
    try {
      await saveFaq({
        data: {
          ...(editing.id ? { id: editing.id } : {}),
          tenant_id: editing.tenant_id || null,
          question: editing.question,
          answer: editing.answer,
          sort_order: editing.sort_order,
          is_active: editing.is_active ?? true,
        },
      });
      toast({ title: "Gespeichert" });
      setEditing(null);
      await load();
    } catch (e: any) {
      toast({ title: "Fehler", description: e?.message ?? "Speichern fehlgeschlagen", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id?: string) => {
    if (!id) return;
    await removeFaq({ data: { id } });
    toast({ title: "Gelöscht" });
    await load();
  };

  const move = async (idx: number, dir: -1 | 1) => {
    const a = items[idx];
    const b = items[idx + dir];
    if (!a?.id || !b?.id) return;
    await Promise.all([
      saveFaq({ data: { id: a.id, tenant_id: a.tenant_id ?? null, question: a.question, answer: a.answer, sort_order: b.sort_order, is_active: a.is_active ?? true } }),
      saveFaq({ data: { id: b.id, tenant_id: b.tenant_id ?? null, question: b.question, answer: b.answer, sort_order: a.sort_order, is_active: b.is_active ?? true } }),
    ]);
    await load();
  };

  return (
    <div className="p-4 sm:p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-heading font-bold">Onboarding-FAQ</h1>
          <p className="text-sm text-muted-foreground">
            Platzhalter: <code>{"{firma}"}</code> und <code>{"{teamleiter}"}</code> werden automatisch ersetzt.
          </p>
        </div>
        <Button
          size="sm"
          onClick={() =>
            setEditing({
              question: "",
              answer: "",
              sort_order: (items[items.length - 1]?.sort_order ?? 0) + 1,
              tenant_id: null,
              is_active: true,
            })
          }
        >
          <Plus className="h-4 w-4 mr-1.5" />
          Neue Frage
        </Button>
      </div>

      {editing && (
        <Card>
          <CardContent className="pt-5 space-y-4">
            <div className="grid sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Gilt für</Label>
                <select
                  className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm"
                  value={editing.tenant_id ?? ""}
                  onChange={(e) => setEditing({ ...editing, tenant_id: e.target.value || null })}
                >
                  <option value="">Alle Firmen</option>
                  {tenants.map((t) => (
                    <option key={t.id} value={t.id}>{t.name}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Reihenfolge</Label>
                <Input
                  type="number"
                  value={editing.sort_order}
                  onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) || 0 })}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Frage</Label>
              <Input
                value={editing.question}
                onChange={(e) => setEditing({ ...editing, question: e.target.value })}
                placeholder="z. B. Entstehen mir irgendwelche Kosten?"
              />
            </div>
            <div className="space-y-1">
              <Label>Antwort</Label>
              <Textarea
                rows={4}
                value={editing.answer}
                onChange={(e) => setEditing({ ...editing, answer: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setEditing(null)}>Abbrechen</Button>
              <Button onClick={handleSave} disabled={saving}>
                <Save className="h-4 w-4 mr-1.5" /> Speichern
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        {items.map((item, idx) => (
          <Card key={item.id ?? idx}>
            <CardContent className="py-4 px-4 flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-sm text-foreground">{item.question}</span>
                  <Badge variant="outline" className="text-[11px]">
                    {item.tenant_id ? tenants.find((t) => t.id === item.tenant_id)?.name ?? "Firma" : "Alle Firmen"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">{item.answer}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {item.id && (
                  <>
                    <Button size="icon" variant="ghost" disabled={idx === 0} onClick={() => move(idx, -1)}>
                      <ArrowUp className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" disabled={idx === items.length - 1} onClick={() => move(idx, 1)}>
                      <ArrowDown className="h-3.5 w-3.5" />
                    </Button>
                  </>
                )}
                <Button size="sm" variant="outline" onClick={() => setEditing(item)}>Bearbeiten</Button>
                {item.id && (
                  <Button size="icon" variant="ghost" onClick={() => handleDelete(item.id)}>
                    <Trash2 className="h-3.5 w-3.5 text-destructive" />
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}