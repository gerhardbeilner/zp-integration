import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, FileText } from "lucide-react";
import { getPostfachContractPrefill, buildPostfachContractPdf } from "@/lib/postfach-tools.functions";
import type { PendingAttachment } from "./MailAttachments";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  peer: string;
  tenantId?: string | null;
  applicationId?: string | null;
  profileId?: string | null;
  onAttach: (file: PendingAttachment, autoMoveFolder: boolean) => void;
}

export function PostfachContractDialog({ open, onOpenChange, peer, tenantId, applicationId, profileId, onAttach }: Props) {
  const prefillFn = useServerFn(getPostfachContractPrefill);
  const buildFn = useServerFn(buildPostfachContractPdf);
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [tenants, setTenants] = useState<{ id: string; name: string }[]>([]);
  const [selectedTenant, setSelectedTenant] = useState("");
  const [employmentType, setEmploymentType] = useState<"Minijob" | "Teilzeit" | "Vollzeit">("Minijob");
  const [fullName, setFullName] = useState("");
  const [address, setAddress] = useState("");
  const [startDate, setStartDate] = useState("");
  const [autoMove, setAutoMove] = useState(true);

  useEffect(() => {
    if (!open || !peer) return;
    setLoading(true);
    prefillFn({ data: { peer, tenantId: tenantId ?? null, applicationId: applicationId ?? null, profileId: profileId ?? null } })
      .then((r) => {
        setTenants(r.tenants);
        setSelectedTenant(r.tenantId);
        setFullName(r.fullName);
        setAddress(r.address);
        setStartDate(r.startDate);
        const et = r.employmentType === "Teilzeit" || r.employmentType === "Vollzeit" ? r.employmentType : "Minijob";
        setEmploymentType(et);
      })
      .catch((e: any) => toast.error(e?.message ?? "Daten konnten nicht geladen werden"))
      .finally(() => setLoading(false));
  }, [open, peer, tenantId, applicationId, profileId, prefillFn]);

  const handleCreate = async () => {
    if (!selectedTenant) { toast.error("Bitte Firma wählen."); return; }
    if (fullName.trim().length < 2) { toast.error("Bitte vollständigen Namen eingeben."); return; }
    setBuilding(true);
    try {
      const res = await buildFn({
        data: { tenantId: selectedTenant, employmentType, fullName: fullName.trim(), address: address.trim(), startDate },
      });
      onAttach({ name: res.filename, type: "application/pdf", data: res.base64, size: Math.round((res.base64.length * 3) / 4) }, autoMove);
      toast.success(`Vertrag „${res.filename}“ als Anhang hinzugefügt.`);
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Vertrag konnte nicht erstellt werden");
    } finally {
      setBuilding(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card text-card-foreground border-border sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-4 w-4" />Arbeitsvertrag erstellen</DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="py-8 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Firma</Label>
              <select value={selectedTenant} onChange={(e) => setSelectedTenant(e.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Beschäftigungsart</Label>
                <select value={employmentType} onChange={(e) => setEmploymentType(e.target.value as any)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm">
                  <option value="Minijob">Minijob</option>
                  <option value="Teilzeit">Teilzeit</option>
                  <option value="Vollzeit">Vollzeit</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Startdatum</Label>
                <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Vollständiger Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Vorname Nachname" />
            </div>
            <div className="space-y-1">
              <Label>Anschrift</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Straße Nr., PLZ Ort" />
            </div>
            <label className="flex items-center gap-2 text-xs text-muted-foreground pt-1">
              <input type="checkbox" checked={autoMove} onChange={(e) => setAutoMove(e.target.checked)} />
              Nach dem Versand automatisch ins Fach „Arbeitsvertrag erhalten“ legen
            </label>
          </div>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Abbrechen</Button>
          <Button type="button" onClick={() => void handleCreate()} disabled={loading || building}>
            {building ? <><Loader2 className="h-4 w-4 animate-spin mr-1.5" />Erstelle PDF …</> : "Als PDF anhängen"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}